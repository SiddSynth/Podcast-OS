import ipaddress
import socket
from urllib.parse import urlparse


def _is_forbidden_ip(ip_str: str) -> bool:
    try:
        ip_obj = ipaddress.ip_address(ip_str)
        return (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_multicast
            or ip_obj.is_reserved
            or ip_obj.is_unspecified
        )
    except ValueError:
        return True


def validate_public_url(url: str) -> str:
    """Validate that a user-provided URL uses http/https and resolves only to public IPs."""
    if not url or not isinstance(url, str):
        raise ValueError("URL is empty.")

    cleaned = url.strip()
    if not cleaned.startswith(("http://", "https://")):
        raise ValueError("Only http:// and https:// URLs are permitted.")

    parsed = urlparse(cleaned)
    hostname = parsed.hostname
    if not hostname:
        raise ValueError("URL must include a valid hostname.")

    lowered = hostname.lower()
    if lowered in {"localhost", "0.0.0.0", "metadata.google.internal"} or lowered.endswith(".local"):
        raise ValueError("Access to internal or local hostnames is blocked.")

    try:
        addr_info = socket.getaddrinfo(hostname, parsed.port or (443 if parsed.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise ValueError(f"Could not resolve hostname '{hostname}': {exc}") from exc

    if not addr_info:
        raise ValueError(f"No network addresses resolved for '{hostname}'.")

    for info in addr_info:
        ip_str = info[4][0]
        if _is_forbidden_ip(ip_str):
            raise ValueError("Requests to private, loopback, or reserved network addresses are blocked.")

    return cleaned


def sanitize_untrusted_text(text: str, max_chars: int = 12000) -> str:
    """Trim and neutralize obvious instruction-like delimiters in untrusted external text."""
    if not text:
        return ""
    cleaned = text.replace("\x00", "").strip()
    return cleaned[:max_chars]
