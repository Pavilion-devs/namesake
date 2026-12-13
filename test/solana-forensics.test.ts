import { describe, expect, it } from "vitest";
import {
  extractHost,
  parseMetaplexMetadata,
  parseMintAuthorities,
  parseToken2022Metadata,
  summarizeForensics,
} from "../engine/solana-forensics.js";

function borshStr(s: string): Buffer {
  const b = Buffer.from(s, "utf8");
  const len = Buffer.alloc(4);
  len.writeUInt32LE(b.length, 0);
  return Buffer.concat([len, b]);
}

describe("solana on-chain binary forensics", () => {
  it("parses SPL mint and freeze authority revocation flags", () => {
    const revoked = Buffer.alloc(82, 0);
    expect(parseMintAuthorities(revoked)).toEqual({ mint_authority_revoked: true, freeze_authority_revoked: true });
    const active = Buffer.alloc(82, 0);
    active.writeUInt32LE(1, 0);
    active.writeUInt32LE(1, 46);
    expect(parseMintAuthorities(active)).toEqual({ mint_authority_revoked: false, freeze_authority_revoked: false });
  });

  it("parses Token-2022 TLV TokenMetadata extension (type 19)", () => {
    const header = Buffer.alloc(166, 0);
    header[165] = 1; // AccountType::Mint
    const payload = Buffer.concat([
      Buffer.alloc(64, 7), // updateAuthority + mint
      borshStr("MOONCAT"),
      borshStr("MOONCAT"),
      borshStr("https://j7m.io/metadata/abc.json"),
    ]);
    const tlv = Buffer.alloc(4);
    tlv.writeUInt16LE(19, 0);
    tlv.writeUInt16LE(payload.length, 2);
    const full = Buffer.concat([header, tlv, payload]);
    expect(parseToken2022Metadata(full)).toEqual({
      name: "MOONCAT",
      symbol: "MOONCAT",
      uri: "https://j7m.io/metadata/abc.json",
    });
  });

  it("parses legacy Metaplex MetadataV1 account bytes", () => {
    const head = Buffer.alloc(65, 0);
    head[0] = 4; // MetadataV1
    const full = Buffer.concat([
      head,
      borshStr("MOONCAT\0\0"),
      borshStr("MOONCAT\0"),
      borshStr("https://ipfs.io/ipfs/QmTest\0"),
    ]);
    expect(parseMetaplexMetadata(full)).toEqual({
      name: "MOONCAT",
      symbol: "MOONCAT",
      uri: "https://ipfs.io/ipfs/QmTest",
    });
  });

  it("clusters shared metadata hosts and exact URIs neutrally", () => {
    expect(extractHost("https://J7M.io/metadata/1.json")).toBe("j7m.io");
    const summary = summarizeForensics([
      { mint: "M1", program: "token-2022", mint_authority_revoked: true, freeze_authority_revoked: true, metadata_source: "token-2022", metadata_uri: "https://j7m.io/1.json", metadata_host: "j7m.io" },
      { mint: "M2", program: "token-2022", mint_authority_revoked: true, freeze_authority_revoked: true, metadata_source: "token-2022", metadata_uri: "https://j7m.io/1.json", metadata_host: "j7m.io" },
      { mint: "M3", program: "spl-token", mint_authority_revoked: true, freeze_authority_revoked: false, metadata_source: "metaplex", metadata_uri: "https://j7m.io/2.json", metadata_host: "j7m.io" },
    ]);
    expect(summary.token_2022_count).toBe(2);
    expect(summary.spl_token_count).toBe(1);
    expect(summary.shared_metadata_uris).toEqual([{ uri: "https://j7m.io/1.json", count: 2, mints: ["M1", "M2"] }]);
    expect(summary.shared_metadata_hosts).toEqual([{ host: "j7m.io", count: 3, mints: ["M1", "M2", "M3"] }]);
  });
});
