import { network } from "hardhat";

async function main() {
  const target = process.env.HARDHAT_NETWORK ?? "localhost";
  if (target !== "localhost" && target !== "educational") {
    throw new Error("Select localhost or the approved educational network.");
  }

  const { ethers } = await network.connect(target);
  const networkInfo = await ethers.provider.getNetwork();
  const configuredId = target === "educational" ? process.env.EDUCATIONAL_CHAIN_ID : "31337";
  if (!configuredId || !/^[0-9]+$/.test(configuredId) ||
      BigInt(configuredId) <= 1n || networkInfo.chainId !== BigInt(configuredId)) {
    throw new Error("RPC chain ID does not match the approved deployment chain.");
  }

  const [owner, issuer] = await ethers.getSigners();
  if (!owner || !issuer || owner.address === issuer.address) {
    throw new Error("Two distinct signers are required: registry owner and issuer.");
  }

  const registry = await ethers.deployContract("CertifyChainRegistry", [], owner);
  const deployment = await registry.deploymentTransaction().wait();
  const address = await registry.getAddress();
  const tx = await registry.authorizeIssuer(issuer.address);
  const authorization = await tx.wait();
  if (deployment?.status !== 1 || authorization?.status !== 1 ||
      !await registry.isIssuerAuthorized(issuer.address)) {
    throw new Error("Registry deployment or issuer authorization could not be confirmed.");
  }

  console.log("CertifyChainRegistry deployed");
  console.log(`  address: ${address}`);
  console.log(`  owner:   ${owner.address}`);
  console.log(`  issuer:  ${issuer.address}`);
  console.log(`  chainId: ${networkInfo.chainId}`);
  console.log(`  deployment receipt: ${deployment.hash}`);
  console.log(`  issuer authorization receipt: ${authorization.hash}`);
  console.log("");
  console.log("Add these values to backend/.env:");
  console.log(`CONTRACT_ADDRESS=${address}`);
  console.log(`WEB3_CHAIN_ID=${networkInfo.chainId}`);
  console.log("ISSUER_PRIVATE_KEY=<private key of the issuer account>");
  console.log("ADMIN_PRIVATE_KEY=<private key of the owner account>");
}

main().catch((error) => {
  const publicErrors = [
    "Select localhost or the approved educational network.",
    "RPC chain ID does not match the approved deployment chain.",
    "Two distinct signers are required: registry owner and issuer.",
    "Registry deployment or issuer authorization could not be confirmed.",
  ];
  console.error(publicErrors.includes(error.message) ? error.message
    : "Deployment failed. Check RPC connectivity, signer settings and transaction receipts privately.");
  process.exitCode = 1;
});
