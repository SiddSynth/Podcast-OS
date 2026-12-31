import ipaddress
import socket
from urllib.parse import urlsplit


def is_public_ip(value: str) -> bool:
    address = ipaddress.ip_address(value)
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
        address = address.ipv4_mapped
    return address.is_global and not address.is_multicast and not address.is_reserved


def resolve_public_url(url: str) -> tuple[str, tuple[str, ...]]:
    """Return the original HTTP URL and the validated addresses for this request."""
    cleaned = url.strip()
    if any(ord(ch) < 32 or ch in ("\\", " ") for ch in cleaned):
        raise ValueError("Enter a valid public website URL.")
    parsed = urlsplit(cleaned)
    hostname = parsed.hostname
    if parsed.scheme not in ("http", "https") or not hostname or parsed.username or parsed.password or "%" in hostname:
        raise ValueError("Enter a public HTTP or HTTPS URL without credentials.")
    port = 443 if parsed.scheme == "https" else 80
    if parsed.port is not None and parsed.port != port:
        raise ValueError("The URL must use the standard website port.")
    if hostname == "localhost" or hostname.endswith(".local"):
        raise ValueError("Choose a public website.")
    try:
        addresses = tuple(dict.fromkeys(record[4][0] for record in socket.getaddrinfo(
            hostname, port, type=socket.SOCK_STREAM, proto=socket.IPPROTO_TCP,
        )))
    except (OSError, UnicodeError):
        raise ValueError("The website hostname could not be resolved.") from None
    if not addresses or not all(is_public_ip(address) for address in addresses):
        raise ValueError("Choose a website with a public network address.")
    return cleaned, addresses


def validate_public_url(url: str) -> str:
    return resolve_public_url(url)[0]


def sanitize_untrusted_text(text: str, max_chars: int = 12000) -> str:
    return (text or "").replace("\x00", "").strip()[:max_chars]
