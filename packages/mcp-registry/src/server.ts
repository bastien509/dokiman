// dokiman-registry: MCP server (stdio) that lets Kiro check Dokiman records during development.
// Three read-only tools, all answered by @dokiman/core, so Kiro sees exactly what the verifier sees:
//   decode_record    decode a verification link offline (card, trust level, link length vs the 900 limit)
//   verify_record    verify a link (and optional body) against the registry, after replaying its logs
//   registry_status  issuers, keys and their status, revocation count, heads, operator key pinning
// No tool writes anything, signs anything, or sends a record ID to the registry (it downloads whole logs).
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  decodeEnvelope,
  describeResult,
  envelopeFromInput,
  fromUtf8,
  MAX_URL_CHARS,
  parseCanonical,
  toBase64url,
  verify,
} from "@dokiman/core";
import type { Trust } from "./trust.js";

const json = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });
const fail = (message: string) => ({ isError: true, content: [{ type: "text" as const, text: message }] });

export interface ServerDeps {
  /** Loads (and verifies) the registry; called on each verify_record / registry_status call. */
  loadTrust: (base?: string) => Promise<Trust>;
}

const linkSchema = z.string().min(1).max(5000).describe("A Dokiman verification link (https://dokiman.amah.ai/v#...) or its bare payload");
const registrySchema = z.string().max(200).optional().describe("Registry site, default https://dokiman.amah.ai (or DOKIMAN_REGISTRY_URL)");

export function createServer(deps: ServerDeps): McpServer {
  const server = new McpServer({ name: "dokiman-registry", version: "0.1.0" }, { capabilities: { tools: {} } });

  server.registerTool(
    "decode_record",
    {
      description:
        "Decode a Dokiman verification link without checking it: the signed card (trust level, issuer, holder, subject), " +
        "the signing key ID, and the link length against the 900-character QR limit. Offline, no registry needed. " +
        "Decoding is not verification: use verify_record for a verdict.",
      inputSchema: { link: linkSchema },
    },
    async ({ link }) => {
      try {
        const env = decodeEnvelope(envelopeFromInput(link));
        const card = parseCanonical(fromUtf8(env.cardBytes));
        const payload = link.includes("#") ? link.slice(link.indexOf("#") + 1) : link;
        const linkLength = "https://dokiman.amah.ai/v#".length + payload.trim().length;
        return json({ verified: false, keyId: toBase64url(env.sigs[0]!.keyId), card, linkLength, maxLinkLength: MAX_URL_CHARS, fitsQrLimit: linkLength <= MAX_URL_CHARS });
      } catch (e) {
        return fail(`not a readable Dokiman record: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
  );

  server.registerTool(
    "verify_record",
    {
      description:
        "Verify a Dokiman record the way the Dokiman verifier does: download the registry and revocation logs, replay them " +
        "(every hash link and operator signature), then run verify(). Returns the verdict (VALID, ALTERED, REVOKED, " +
        "UNKNOWN_ISSUER, UNREADABLE), the trust level, the reasons, and what the verifier page may show. VALID means the " +
        "record is unchanged and signed by a key the registry lists for that issuer; it does not mean the facts are true.",
      inputSchema: {
        link: linkSchema,
        body: z.string().max(200_000).optional().describe("Optional record body as JSON text (grades, evidence list, witnesses), e.g. from a .dokiman.json file; any key order or spacing"),
        registry: registrySchema,
      },
    },
    async ({ link, body, registry }) => {
      let trust: Trust;
      try {
        trust = await deps.loadTrust(registry);
      } catch (e) {
        return fail(`registry not trusted, no verdict given: ${e instanceof Error ? e.message : String(e)}`);
      }
      // Any JSON spelling of the body is accepted: verify() validates it and recomputes its digest
      // from the canonical form, so key order or spacing cannot make a changed body pass.
      let bodyValue: unknown;
      if (body !== undefined) {
        try {
          bodyValue = JSON.parse(body);
        } catch {
          bodyValue = body; // not JSON: verify() reports UNREADABLE / BODY_FORMAT
        }
      }
      const r = verify(link, trust.ctx, bodyValue);
      const p = describeResult(r);
      return json({
        verdict: r.verdict,
        trust: r.trust ?? null,
        reasons: r.reasons,
        bodyChecked: r.bodyChecked,
        witnessesChecked: r.witnessesChecked,
        issuer: r.issuer ? { issuerId: r.issuer.issuerId, name: r.issuer.name, demo: r.issuer.demo } : null,
        key: r.key ? { keyId: r.key.keyId, label: r.key.label, validFrom: r.key.validFrom, retiredOn: r.key.retiredOn ?? null, compromised: !!r.key.compromised } : null,
        revocation: r.revocation ?? null,
        presentation: p,
        registry: { source: trust.source, registrySeq: trust.registryHead.seq, revocationSeq: trust.revocationHead.seq, checkedAt: trust.fetchedAt, operatorPinned: trust.operatorPinned },
      });
    },
  );

  server.registerTool(
    "registry_status",
    {
      description:
        "Load and replay the Dokiman registry: list issuers with their keys (valid from, retired, compromised), the number " +
        "of revoked records, both log heads, and whether the operator key was pinned from config or taken from the site.",
      inputSchema: { registry: registrySchema },
    },
    async ({ registry }) => {
      let trust: Trust;
      try {
        trust = await deps.loadTrust(registry);
      } catch (e) {
        return fail(`registry does not verify: ${e instanceof Error ? e.message : String(e)}`);
      }
      const keys = [...trust.registry.keys.values()];
      return json({
        source: trust.source,
        verified: true,
        operatorPublicKey: trust.operatorPublicKey,
        operatorPinned: trust.operatorPinned,
        registryHead: trust.registryHead,
        revocationHead: trust.revocationHead,
        revokedRecords: trust.revocations.records.size,
        issuers: [...trust.registry.issuers.values()].map((i) => ({
          issuerId: i.issuerId,
          name: i.name,
          kind: i.kind,
          demo: i.demo,
          keys: keys
            .filter((k) => k.issuerId === i.issuerId)
            .map((k) => ({ keyId: k.keyId, label: k.label, validFrom: k.validFrom, retiredOn: k.retiredOn ?? null, compromised: k.compromised ?? null })),
        })),
      });
    },
  );
  return server;
}
