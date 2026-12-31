"""Optional per-workspace storage in the current Windows user's credential set."""

import ctypes
from ctypes import wintypes
from hashlib import sha256
import os
from pathlib import Path
from typing import Protocol

CRED_TYPE_GENERIC = 1
CRED_PERSIST_LOCAL_MACHINE = 2  # Same Windows user on this computer, across sign-ins.
CRED_MAX_CREDENTIAL_BLOB_SIZE = 2560
ERROR_NOT_FOUND = 1168
ERROR_NO_SUCH_LOGON_SESSION = 1312
LOAD_LIBRARY_SEARCH_SYSTEM32 = 0x00000800


class CredentialStoreError(RuntimeError):
    pass


class CredentialStoreUnavailable(CredentialStoreError):
    pass


class CredentialStore(Protocol):
    def read(self) -> bytes | None: ...
    def write(self, payload: bytes) -> None: ...
    def remove(self) -> None: ...


class _Credential(ctypes.Structure):
    _fields_ = [
        ("flags", wintypes.DWORD),
        ("type", wintypes.DWORD),
        ("target_name", wintypes.LPWSTR),
        ("comment", wintypes.LPWSTR),
        ("last_written", wintypes.FILETIME),
        ("blob_size", wintypes.DWORD),
        ("blob", ctypes.POINTER(wintypes.BYTE)),
        ("persist", wintypes.DWORD),
        ("attribute_count", wintypes.DWORD),
        ("attributes", ctypes.c_void_p),
        ("target_alias", wintypes.LPWSTR),
        ("user_name", wintypes.LPWSTR),
    ]


class WindowsCredentialStore:
    def __init__(self, target: str):
        self.target = target
        try:
            self.api = ctypes.WinDLL("Advapi32.dll", use_last_error=True, winmode=LOAD_LIBRARY_SEARCH_SYSTEM32)
        except (AttributeError, OSError):
            raise CredentialStoreUnavailable() from None
        pointer = ctypes.POINTER(_Credential)
        self.api.CredReadW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.POINTER(pointer)]
        self.api.CredWriteW.argtypes = [pointer, wintypes.DWORD]
        self.api.CredDeleteW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD]
        self.api.CredFree.argtypes = [ctypes.c_void_p]
        for operation in (self.api.CredReadW, self.api.CredWriteW, self.api.CredDeleteW):
            operation.restype = wintypes.BOOL
        self.api.CredFree.restype = None

    @staticmethod
    def _raise_last_error(code):
        if code == ERROR_NO_SUCH_LOGON_SESSION:
            raise CredentialStoreUnavailable()
        raise CredentialStoreError()

    def read(self) -> bytes | None:
        entry = ctypes.POINTER(_Credential)()
        if not self.api.CredReadW(self.target, CRED_TYPE_GENERIC, 0, ctypes.byref(entry)):
            code = ctypes.get_last_error()
            if code == ERROR_NOT_FOUND:
                return None
            self._raise_last_error(code)
        try:
            credential = entry.contents
            if credential.blob_size > CRED_MAX_CREDENTIAL_BLOB_SIZE:
                raise CredentialStoreError()
            if not credential.blob:
                return b""
            return ctypes.string_at(credential.blob, credential.blob_size)
        finally:
            self.api.CredFree(entry)

    def write(self, payload: bytes) -> None:
        if not 0 < len(payload) <= CRED_MAX_CREDENTIAL_BLOB_SIZE:
            raise CredentialStoreError()
        buffer = (wintypes.BYTE * len(payload)).from_buffer_copy(payload)
        entry = _Credential(
            type=CRED_TYPE_GENERIC,
            target_name=self.target,
            comment="PodcastOS Gemini credential for a private workspace",
            blob_size=len(buffer),
            blob=buffer,
            persist=CRED_PERSIST_LOCAL_MACHINE,
            user_name="Gemini API",
        )
        try:
            if not self.api.CredWriteW(ctypes.byref(entry), 0):
                self._raise_last_error(ctypes.get_last_error())
        finally:
            ctypes.memset(buffer, 0, len(buffer))

    def remove(self) -> None:
        if not self.api.CredDeleteW(self.target, CRED_TYPE_GENERIC, 0):
            code = ctypes.get_last_error()
            if code != ERROR_NOT_FOUND:
                self._raise_last_error(code)


def workspace_credential_store(database: Path) -> CredentialStore | None:
    if os.name != "nt" or str(database) == ":memory:":
        return None
    workspace = sha256(os.path.normcase(str(database.resolve())).encode("utf-8")).hexdigest()
    try:
        return WindowsCredentialStore("PodcastOS/Gemini/" + workspace)
    except CredentialStoreUnavailable:
        return None
