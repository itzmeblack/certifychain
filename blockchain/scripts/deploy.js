import { network } from "hardhat";

async function main() {
  const { ethers } = await network.connect(process.env.HARDHAT_NETWORK ?? "localhost");
  const signers = await ethers.getSigners();

  if (signers.length < 2) {
    throw new Error("At least two signers are required: owner and issuer.");
  }

  const [owner, issuer] = signers;
  const registry = await ethers.deployContract("CertifyChainRegistry", { signer: owner });
  await registry.waitForDeployment();

  const address = await registry.getAddress();
  const tx = await registry.authorizeIssuer(issuer.address);
  await tx.wait();

  const networkInfo = await ethers.provider.getNetwork();

  console.log("CertifyChainRegistry deployed");
  console.log(`  address: ${address}`);
  console.log(`  owner:   ${owner.address}`);
  console.log(`  issuer:  ${issuer.address}`);
  console.log(`  chainId: ${networkInfo.chainId}`);
  console.log("");
  console.log("Add these values to backend/.env:");
  console.log(`CONTRACT_ADDRESS=${address}`);
  console.log(`WEB3_CHAIN_ID=${networkInfo.chainId}`);
  console.log("ISSUER_PRIVATE_KEY=<private key of the issuer account>");
  console.log("ADMIN_PRIVATE_KEY=<private key of the owner account>");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
