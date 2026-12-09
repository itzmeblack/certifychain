// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title CertifyChainRegistry
/// @notice Minimal on-chain registry for academic document fingerprints.
/// @dev Only hashes and issuer addresses are stored. No personal data or files.
contract CertifyChainRegistry {
    struct Certificate {
        bytes32 documentHash;
        address issuer;
        uint64 issuedAt;
        bool revoked;
        uint64 revokedAt;
    }

    address public immutable owner;

    mapping(bytes32 => Certificate) private _certificates;
    mapping(bytes32 => bool) private _registered;
    mapping(address => bool) public authorizedIssuers;

    event IssuerAuthorized(address indexed issuer, address indexed admin);
    event IssuerRemoved(address indexed issuer, address indexed admin);
    event DocumentCertified(bytes32 indexed documentHash, address indexed issuer, uint64 issuedAt);
    event DocumentRevoked(bytes32 indexed documentHash, address indexed actor, uint64 revokedAt);

    error NotOwner();
    error NotAuthorizedIssuer();
    error NotDocumentIssuer();
    error DocumentAlreadyExists();
    error DocumentNotFound();
    error AlreadyRevoked();
    error InvalidHash();
    error InvalidAddress();

    constructor() {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyAuthorizedIssuer() {
        if (!authorizedIssuers[msg.sender]) revert NotAuthorizedIssuer();
        _;
    }

    /// @notice Authorizes an issuer address. Only the contract owner can call this.
    function authorizeIssuer(address issuer) external onlyOwner {
        if (issuer == address(0)) revert InvalidAddress();
        authorizedIssuers[issuer] = true;
        emit IssuerAuthorized(issuer, msg.sender);
    }

    /// @notice Removes an issuer. Existing certificates remain valid until revoked.
    function removeIssuer(address issuer) external onlyOwner {
        authorizedIssuers[issuer] = false;
        emit IssuerRemoved(issuer, msg.sender);
    }

    /// @notice Registers a document hash. Only authorized issuers can certify.
    function certifyDocument(bytes32 documentHash) external onlyAuthorizedIssuer {
        if (documentHash == bytes32(0)) revert InvalidHash();
        if (_registered[documentHash]) revert DocumentAlreadyExists();

        _registered[documentHash] = true;
        _certificates[documentHash] = Certificate({
            documentHash: documentHash,
            issuer: msg.sender,
            issuedAt: uint64(block.timestamp),
            revoked: false,
            revokedAt: 0
        });

        emit DocumentCertified(documentHash, msg.sender, uint64(block.timestamp));
    }

    /// @notice Revokes a certificate previously issued by the caller.
    function revokeDocument(bytes32 documentHash) external onlyAuthorizedIssuer {
        Certificate storage cert = _certificates[documentHash];
        if (!_registered[documentHash]) revert DocumentNotFound();
        if (cert.issuer != msg.sender) revert NotDocumentIssuer();
        if (cert.revoked) revert AlreadyRevoked();

        cert.revoked = true;
        cert.revokedAt = uint64(block.timestamp);
        emit DocumentRevoked(documentHash, msg.sender, uint64(block.timestamp));
    }

    /// @notice Administrative revocation for compromised or removed issuers.
    function adminRevokeDocument(bytes32 documentHash) external onlyOwner {
        Certificate storage cert = _certificates[documentHash];
        if (!_registered[documentHash]) revert DocumentNotFound();
        if (cert.revoked) revert AlreadyRevoked();

        cert.revoked = true;
        cert.revokedAt = uint64(block.timestamp);
        emit DocumentRevoked(documentHash, msg.sender, uint64(block.timestamp));
    }

    /// @notice Returns the public certificate record for a document hash.
    function verifyDocument(bytes32 documentHash)
        external
        view
        returns (
            bool exists,
            address issuer,
            uint64 issuedAt,
            bool revoked,
            uint64 revokedAt
        )
    {
        Certificate storage cert = _certificates[documentHash];
        if (!_registered[documentHash]) {
            return (false, address(0), 0, false, 0);
        }
        return (true, cert.issuer, cert.issuedAt, cert.revoked, cert.revokedAt);
    }

    function isIssuerAuthorized(address issuer) external view returns (bool) {
        return authorizedIssuers[issuer];
    }
}
