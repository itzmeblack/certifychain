"""Run the HTTP smoke test with a disposable SQLite database and loopback Hardhat node."""

from __future__ import annotations

import argparse
import io
import os
import re
import secrets
import socket
import subprocess
import sys
import tempfile
import threading
import time
from contextlib import redirect_stdout
from pathlib import Path
from wsgiref.simple_server import WSGIRequestHandler, make_server

from eth_account import Account
from web3 import Web3

import integration_smoke_test as smoke

ROOT = Path(__file__).resolve().parent.parent
BLOCKCHAIN = ROOT / "blockchain"
CHAIN_ID = 31337
FRONTEND = ROOT / "frontend" / "dist"


class QuietHandler(WSGIRequestHandler):
    def log_message(self, format, *args):
        pass


def available_port() -> int:
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


def wait_for_rpc(process: subprocess.Popen, web3: Web3):
    deadline = time.monotonic() + 30
    while process.poll() is None and time.monotonic() < deadline:
        if web3.is_connected():
            if web3.eth.chain_id != CHAIN_ID or web3.eth.block_number != 0:
                raise RuntimeError("Expected a fresh isolated Hardhat chain.")
            return
        time.sleep(0.2)
    raise RuntimeError("The isolated Hardhat node did not start.")


def browser_app(django_app):
    from whitenoise import WhiteNoise

    static_app = WhiteNoise(django_app, root=str(FRONTEND))

    def serve(environ, start_response):
        path = environ["PATH_INFO"]
        if (
            environ["REQUEST_METHOD"] in {"GET", "HEAD"}
            and not path.startswith(("/api/", "/admin/", "/assets/"))
            and not Path(path).suffix
        ):
            environ = {**environ, "PATH_INFO": "/index.html"}
        return static_app(environ, start_response)

    return serve


def run_demo(web3: Web3, rpc: str, database: Path, browser: bool):
    owner, issuer = Account.create(), Account.create()
    for signer in (owner, issuer):
        result = web3.provider.make_request(
            "hardhat_setBalance", [signer.address, hex(web3.to_wei(10, "ether"))]
        )
        if "error" in result:
            raise RuntimeError("Could not fund the temporary signer on loopback Hardhat.")

    config = {
        **os.environ,
        "HARDHAT_NETWORK": "educational",
        "EDUCATIONAL_RPC_URL": rpc,
        "EDUCATIONAL_OWNER_PRIVATE_KEY": owner.key.to_0x_hex(),
        "EDUCATIONAL_ISSUER_PRIVATE_KEY": issuer.key.to_0x_hex(),
    }
    deploy = ["node", "scripts/deploy.js"]
    wrong_chain = subprocess.run(
        deploy, cwd=BLOCKCHAIN, env={**config, "EDUCATIONAL_CHAIN_ID": "11155111"},
        capture_output=True, text=True, timeout=30,
    )
    if (wrong_chain.returncode == 0 or web3.eth.block_number != 0 or
            "RPC chain ID does not match" not in wrong_chain.stderr):
        raise RuntimeError("Deployment did not reject the mismatched chain before sending transactions.")
    result = subprocess.run(
        deploy, cwd=BLOCKCHAIN, env={**config, "EDUCATIONAL_CHAIN_ID": str(CHAIN_ID)},
        capture_output=True, text=True, timeout=30,
    )
    match = re.search(r"^  address: (0x[a-fA-F0-9]{40})$", result.stdout, re.MULTILINE)
    if result.returncode != 0 or not match:
        raise RuntimeError("The educational deployment script failed on loopback Hardhat.")
    print("Educational deploy path: wrong chain rejected; registry deployed and issuer authorized on loopback.")
    address = match.group(1)

    os.environ.update(
        DJANGO_SETTINGS_MODULE="config.settings",
        DJANGO_DEBUG="False",
        DJANGO_COLORS="nocolor",
        DJANGO_SECRET_KEY=secrets.token_urlsafe(50),
        DJANGO_ALLOWED_HOSTS="127.0.0.1",
        DATABASE_URL="",
        DB_ENGINE="sqlite",
        COOKIE_SECURE="False",
        SECURE_SSL_REDIRECT="False",
        CSRF_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SAMESITE="Lax",
        WEB3_PROVIDER_URL=rpc,
        WEB3_CHAIN_ID=str(CHAIN_ID),
        CONTRACT_ADDRESS=address,
        ISSUER_PRIVATE_KEY=issuer.key.to_0x_hex(),
        ADMIN_PRIVATE_KEY="",
        BLOCKCHAIN_NETWORK_NAME="Hardhat isolated",
        BLOCKCHAIN_EXPLORER_URL="",
        DEMO_ISSUER_PASSWORD=smoke.PASSWORD,
        DEMO_STUDENT_PASSWORD="EtudiantDemo2026!",
        DEMO_ADMIN_PASSWORD=secrets.token_urlsafe(24),
    )
    sys.path.insert(0, str(ROOT / "backend"))

    from django.conf import settings
    from django.core.management import call_command
    from django.core.wsgi import get_wsgi_application

    settings.DATABASES["default"]["NAME"] = database
    with redirect_stdout(io.StringIO()):
        app = get_wsgi_application()
        call_command("migrate", verbosity=0, interactive=False)
        call_command("seed_demo", stdout=io.StringIO())

    if browser:
        with make_server("127.0.0.1", 0, browser_app(app), handler_class=QuietHandler) as server:
            print(f"Browser rehearsal: http://127.0.0.1:{server.server_port}/", flush=True)
            print("Use the fictional local issuer and student accounts listed in the repository README.", flush=True)
            thread = threading.Thread(target=server.serve_forever)
            thread.start()
            try:
                input("Press Enter or Ctrl+C to stop the disposable rehearsal. ")
            except (EOFError, KeyboardInterrupt):
                pass
            finally:
                server.shutdown()
                thread.join()
        return 0

    with make_server("127.0.0.1", 0, app, handler_class=QuietHandler) as server:
        smoke.BASE_URL = f"http://127.0.0.1:{server.server_port}"
        thread = threading.Thread(target=server.serve_forever)
        thread.start()
        try:
            result = smoke.main()
        finally:
            server.shutdown()
            thread.join()

    from api.models import Document, Transaction

    document = Document.objects.get()
    transactions = list(document.transactions.order_by("block_number"))
    if [tx.action for tx in transactions] != [Transaction.Action.CERTIFY, Transaction.Action.REVOKE]:
        raise RuntimeError("Expected exactly one certification and one revocation transaction.")
    for tx in transactions:
        receipt = web3.eth.get_transaction_receipt(tx.tx_hash)
        if tx.status != Transaction.Status.CONFIRMED or receipt.status != 1:
            raise RuntimeError("A recorded transaction is missing a successful chain receipt.")
        print(f"{tx.action}: confirmed at block {receipt.blockNumber}; receipt {receipt.transactionHash.hex()}")
    print(f"Isolated rehearsal complete for {document.reference}.")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", action="store_true", help="Serve the local frontend until Ctrl+C.")
    args = parser.parse_args()
    if args.browser and not (FRONTEND / "index.html").is_file():
        parser.error("Build the frontend with VITE_API_BASE_URL=/api before starting browser mode.")

    port = available_port()
    rpc = f"http://127.0.0.1:{port}"
    web3 = Web3(Web3.HTTPProvider(rpc, request_kwargs={"timeout": 2}))
    cli = BLOCKCHAIN / "node_modules/hardhat/dist/src/cli.js"
    with tempfile.TemporaryDirectory(prefix="certifychain-demo-") as directory:
        with subprocess.Popen(
            ["node", str(cli), "node", "--hostname", "127.0.0.1", "--port", str(port)],
            cwd=BLOCKCHAIN,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        ) as hardhat:
            try:
                wait_for_rpc(hardhat, web3)
                return run_demo(web3, rpc, Path(directory) / "demo.sqlite3", args.browser)
            finally:
                hardhat.terminate()
                hardhat.wait(timeout=10)
                from django.db import connections
                from django.conf import settings

                if settings.configured:
                    connections.close_all()


if __name__ == "__main__":
    sys.exit(main())
