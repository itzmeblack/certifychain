import { expect } from "chai";
import { network } from "hardhat";

const DOCUMENT_HASH = `0x${"ab".repeat(32)}`;
const OTHER_HASH = `0x${"cd".repeat(32)}`;
const ZERO_HASH = `0x${"00".repeat(32)}`;

describe("CertifyChainRegistry", function () {
  let ethers;
  let registry;
  let owner;
  let issuer;
  let otherIssuer;

  beforeEach(async function () {
    ({ ethers } = await network.connect());
    [owner, issuer, otherIssuer] = await ethers.getSigners();

    registry = await ethers.deployContract("CertifyChainRegistry", { signer: owner });
    await registry.waitForDeployment();
    await (await registry.authorizeIssuer(issuer.address)).wait();
    await (await registry.authorizeIssuer(otherIssuer.address)).wait();
  });

  it("sets the deployer as owner", async function () {
    expect(await registry.owner()).to.equal(owner.address);
  });

  it("authorizes and removes issuers", async function () {
    expect(await registry.isIssuerAuthorized(issuer.address)).to.equal(true);
    await (await registry.removeIssuer(issuer.address)).wait();
    expect(await registry.isIssuerAuthorized(issuer.address)).to.equal(false);
  });

  it("rejects issuer authorization from a non-owner", async function () {
    await expect(
      registry.connect(issuer).authorizeIssuer(otherIssuer.address),
    ).to.be.revertedWithCustomError(registry, "NotOwner");
  });

  it("certifies a document and exposes its public record", async function () {
    await expect(registry.connect(issuer).certifyDocument(DOCUMENT_HASH))
      .to.emit(registry, "DocumentCertified")
      .withArgs(DOCUMENT_HASH, issuer.address, (value) => value > 0n);

    const record = await registry.verifyDocument(DOCUMENT_HASH);
    expect(record.exists).to.equal(true);
    expect(record.issuer).to.equal(issuer.address);
    expect(record.issuedAt).to.be.greaterThan(0n);
    expect(record.revoked).to.equal(false);
    expect(record.revokedAt).to.equal(0n);
  });

  it("rejects duplicate document hashes", async function () {
    await (await registry.connect(issuer).certifyDocument(DOCUMENT_HASH)).wait();
    await expect(
      registry.connect(issuer).certifyDocument(DOCUMENT_HASH),
    ).to.be.revertedWithCustomError(registry, "DocumentAlreadyExists");
  });

  it("rejects certification by an unauthorized signer", async function () {
    const [, , , outsider] = await ethers.getSigners();
    await expect(
      registry.connect(outsider).certifyDocument(OTHER_HASH),
    ).to.be.revertedWithCustomError(registry, "NotAuthorizedIssuer");
  });

  it("rejects the zero hash", async function () {
    await expect(
      registry.connect(issuer).certifyDocument(ZERO_HASH),
    ).to.be.revertedWithCustomError(registry, "InvalidHash");
  });

  it("lets the issuing address revoke its own document", async function () {
    await (await registry.connect(issuer).certifyDocument(DOCUMENT_HASH)).wait();
    await expect(registry.connect(issuer).revokeDocument(DOCUMENT_HASH))
      .to.emit(registry, "DocumentRevoked")
      .withArgs(DOCUMENT_HASH, issuer.address, (value) => value > 0n);

    const record = await registry.verifyDocument(DOCUMENT_HASH);
    expect(record.revoked).to.equal(true);
    expect(record.revokedAt).to.be.greaterThan(0n);
  });

  it("prevents another issuer from revoking a document", async function () {
    await (await registry.connect(issuer).certifyDocument(DOCUMENT_HASH)).wait();
    await expect(
      registry.connect(otherIssuer).revokeDocument(DOCUMENT_HASH),
    ).to.be.revertedWithCustomError(registry, "NotDocumentIssuer");
  });

  it("prevents double revocation", async function () {
    await (await registry.connect(issuer).certifyDocument(DOCUMENT_HASH)).wait();
    await (await registry.connect(issuer).revokeDocument(DOCUMENT_HASH)).wait();
    await expect(
      registry.connect(issuer).revokeDocument(DOCUMENT_HASH),
    ).to.be.revertedWithCustomError(registry, "AlreadyRevoked");
  });

  it("lets the owner revoke a document administratively", async function () {
    await (await registry.connect(issuer).certifyDocument(DOCUMENT_HASH)).wait();
    await expect(registry.connect(owner).adminRevokeDocument(DOCUMENT_HASH))
      .to.emit(registry, "DocumentRevoked")
      .withArgs(DOCUMENT_HASH, owner.address, (value) => value > 0n);

    const record = await registry.verifyDocument(DOCUMENT_HASH);
    expect(record.revoked).to.equal(true);
  });

  it("blocks removed issuers from certifying and revoking", async function () {
    await (await registry.connect(issuer).certifyDocument(DOCUMENT_HASH)).wait();
    await (await registry.removeIssuer(issuer.address)).wait();

    await expect(
      registry.connect(issuer).certifyDocument(OTHER_HASH),
    ).to.be.revertedWithCustomError(registry, "NotAuthorizedIssuer");
    await expect(
      registry.connect(issuer).revokeDocument(DOCUMENT_HASH),
    ).to.be.revertedWithCustomError(registry, "NotAuthorizedIssuer");

    const record = await registry.verifyDocument(DOCUMENT_HASH);
    expect(record.exists).to.equal(true);
    expect(record.revoked).to.equal(false);
  });

  it("returns an empty record for an unknown hash", async function () {
    const record = await registry.verifyDocument(OTHER_HASH);
    expect(record.exists).to.equal(false);
    expect(record.issuer).to.equal("0x0000000000000000000000000000000000000000");
  });
});
