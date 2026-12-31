"""Build and verify the private Docker Compose edition from a fresh stage."""

import argparse
import json
from pathlib import Path
import subprocess
from uuid import uuid4

from smoke_buyer import add_release_fixture, local_client, require_free_ports, require_fresh_stage, wait_ready


def docker(*args, capture=False, check=True):
    return subprocess.run(
        ["docker", "--context", "default", *args], check=check, text=True, capture_output=capture
    ).stdout


def run(source):
    require_fresh_stage(source)
    compose_file = source / "docker-compose.yml"
    if not compose_file.is_file():
        raise ValueError("The staged source is missing docker-compose.yml.")
    require_free_ports(3000)
    project = "podcastos-smoke-" + uuid4().hex[:10]
    compose_args = ("compose", "--project-name", project, "--file", str(compose_file))

    def compose(*args, **kwargs):
        return docker(*compose_args, *args, **kwargs)

    def verify_bindings():
        def ports(service):
            container = compose("ps", "-q", service, capture=True).strip()
            return json.loads(docker("inspect", "--format", "{{json .NetworkSettings.Ports}}", container, capture=True)) or {}

        if any(ports("backend").values()):
            raise RuntimeError("Compose published the private backend port.")
        if ports("frontend") != {"3000/tcp": [{"HostIp": "127.0.0.1", "HostPort": "3000"}]}:
            raise RuntimeError("Compose must publish the frontend on loopback only.")

    call = local_client(3000)
    try:
        compose("up", "--build", "--wait", "--wait-timeout", "180")
        wait_ready(call)
        verify_bindings()
        verify_workspace = add_release_fixture(source, call)
        compose("up", "--force-recreate", "--wait", "--wait-timeout", "180")
        wait_ready(call)
        verify_bindings()
        verify_workspace()
        print("Compose stage passed: healthy services, loopback binding, exact subtitle and upload after container recreation.")
    except Exception:
        compose("logs", "--tail", "80", check=False)
        raise
    finally:
        compose("down", check=False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    run(parser.parse_args().source.resolve())
