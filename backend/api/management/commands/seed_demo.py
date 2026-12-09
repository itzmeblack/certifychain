from __future__ import annotations

import os

from django.core.management.base import BaseCommand

from api.models import Organization, User
from api.services import blockchain as chain

DEFAULT_ISSUER_ADDRESS = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"

USERS = [
    {
        "email": "admin@certifychain.test",
        "full_name": "Administrateur Démo",
        "role": User.Role.ADMIN,
        "password": os.environ.get("DEMO_ADMIN_PASSWORD", "AdminDemo2026!"),
        "is_staff": True,
        "is_superuser": True,
    },
    {
        "email": "emetteur@certifychain.test",
        "full_name": "Issuer Démo",
        "role": User.Role.ISSUER,
        "password": os.environ.get("DEMO_ISSUER_PASSWORD", "EmetteurDemo2026!"),
    },
    {
        "email": "etudiant@certifychain.test",
        "full_name": "Étudiant Démo",
        "role": User.Role.STUDENT,
        "password": os.environ.get("DEMO_STUDENT_PASSWORD", "EtudiantDemo2026!"),
    },
    {
        "email": "etudiant2@certifychain.test",
        "full_name": "Étudiante Démo",
        "role": User.Role.STUDENT,
        "password": os.environ.get("DEMO_STUDENT_PASSWORD", "EtudiantDemo2026!"),
    },
]


class Command(BaseCommand):
    help = "Crée l'organisation et les comptes fictifs de démonstration CertifyChain."

    def add_arguments(self, parser):
        parser.add_argument(
            "--issuer-address",
            default=os.environ.get("DEMO_ISSUER_ADDRESS", ""),
            help="Adresse Ethereum de l'émetteur (par défaut : compte Hardhat #1).",
        )
        parser.add_argument(
            "--reset-passwords",
            action="store_true",
            help="Réinitialise les mots de passe des comptes de démonstration.",
        )

    def handle(self, *args, **options):
        signing_address = options["issuer_address"]
        if not signing_address:
            signing_address = chain.current_issuer_address() or DEFAULT_ISSUER_ADDRESS

        organization, created = Organization.objects.update_or_create(
            code="INSA-DEMO",
            defaults={
                "name": "Institut National des Sciences Appliquées (fictif)",
                "signing_address": signing_address,
                "is_active": True,
            },
        )
        self.stdout.write(
            self.style.SUCCESS(
                f"Organization {'créée' if created else 'mise à jour'} : {organization.name}"
            )
        )
        self.stdout.write(f"Signing address : {signing_address}")

        for spec in USERS:
            email = spec["email"]
            user, user_created = User.objects.get_or_create(
                email=email,
                defaults={
                    "full_name": spec["full_name"],
                    "role": spec["role"],
                    "organization": organization if spec["role"] != User.Role.ADMIN else None,
                    "is_staff": spec.get("is_staff", False),
                    "is_superuser": spec.get("is_superuser", False),
                    "is_active": True,
                },
            )
            changed = False
            if not user_created:
                user.full_name = spec["full_name"]
                user.role = spec["role"]
                user.organization = (
                    organization if spec["role"] != User.Role.ADMIN else None
                )
                user.is_staff = spec.get("is_staff", user.is_staff)
                user.is_superuser = spec.get("is_superuser", user.is_superuser)
                user.is_active = True
                changed = True
            if user_created or options["reset_passwords"]:
                user.set_password(spec["password"])
                changed = True
            if changed:
                user.save()
            self.stdout.write(
                f"  {'créé' if user_created else 'existant'} | {user.role:<7} | {email}"
            )

        self.stdout.write("")
        self.stdout.write(self.style.WARNING("Comptes de démonstration (fictitious data) :"))
        for spec in USERS:
            self.stdout.write(f"  {spec['role']:<7} {spec['email']} / {spec['password']}")
        self.stdout.write("")
        self.stdout.write(
            "Prochaine étape : lancer Hardhat, déployer le contrat, renseigner CONTRACT_ADDRESS, "
            "puis certifier un PDF via l'interface."
        )
