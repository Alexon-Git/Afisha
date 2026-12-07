"""Bounded, DNS-pinned download of an editor-approved event image."""

import http.client
import ipaddress
import socket
import ssl
import time
from io import BytesIO
from urllib.parse import urljoin, urlsplit

from fastapi import UploadFile

from .event_service import EventService
from .exceptions import InvalidImageError


class ImageFetchError(ValueError):
    pass


def _public_address(host: str) -> str:
    try:
        addresses = socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
    except OSError as exc:
        raise ImageFetchError('Адрес изображения недоступен') from exc
    if not addresses:
        raise ImageFetchError('Адрес изображения недоступен')
    for address in addresses:
        ip = ipaddress.ip_address(address[4][0])
        if not ip.is_global:
            raise ImageFetchError('Адрес изображения ведёт во внутреннюю сеть')
    return addresses[0][4][0]


def _read(url: str, deadline: float) -> tuple[bytes, str | None]:
    parts = urlsplit(url)
    if parts.scheme not in ('http', 'https') or not parts.hostname or parts.username or parts.password:
        raise ImageFetchError('Некорректный адрес изображения')
    if any(ord(c) < 33 or ord(c) == 127 or c == '\\' for c in url):
        raise ImageFetchError('Некорректный адрес изображения')
    try:
        port = parts.port or (443 if parts.scheme == 'https' else 80)
    except ValueError as exc:
        raise ImageFetchError('Некорректный адрес изображения') from exc
    if port not in (80, 443):
        raise ImageFetchError('Разрешены только порты 80 и 443')
    timeout = min(5, deadline - time.monotonic())
    if timeout <= 0:
        raise ImageFetchError('Источник изображения отвечает слишком долго')
    address = _public_address(parts.hostname)
    # Connect to the checked IP, but keep the original host for TLS SNI and certificate validation.
    if parts.scheme == 'https':
        connection = http.client.HTTPSConnection(parts.hostname, port, timeout=timeout, context=ssl.create_default_context())
    else:
        connection = http.client.HTTPConnection(parts.hostname, port, timeout=timeout)
    connection._create_connection = lambda _target, timeout, source_address=None: socket.create_connection((address, port), timeout, source_address)
    try:
        path = (parts.path or '/') + (f'?{parts.query}' if parts.query else '')
        connection.request('GET', path, headers={'Accept': 'image/jpeg,image/png,image/webp', 'Accept-Encoding': 'identity'})
        response = connection.getresponse()
        if response.status in (301, 302, 303, 307, 308):
            return b'', urljoin(url, response.getheader('Location') or '')
        if response.status != 200:
            raise ImageFetchError(f'Источник изображения ответил HTTP {response.status}')
        length = response.getheader('Content-Length')
        if length and length.isdecimal() and int(length) > EventService._MAX_UPLOAD_SIZE:
            raise ImageFetchError('Изображение больше 5 МБ')
        chunks, total = [], 0
        while True:
            if time.monotonic() > deadline:
                raise ImageFetchError('Источник изображения отвечает слишком долго')
            chunk = response.read(65536)
            if not chunk:
                break
            total += len(chunk)
            if total > EventService._MAX_UPLOAD_SIZE:
                raise ImageFetchError('Изображение больше 5 МБ')
            chunks.append(chunk)
        return b''.join(chunks), None
    except (OSError, http.client.HTTPException) as exc:
        raise ImageFetchError('Не удалось загрузить изображение') from exc
    finally:
        connection.close()


def save_external_image(service: EventService, url: str) -> str:
    seen = set()
    deadline = time.monotonic() + 15  # total budget across redirects and slow reads
    for _ in range(4):
        if url in seen:
            raise ImageFetchError('Циклический редирект изображения')
        seen.add(url)
        content, redirect = _read(url, deadline)
        if redirect:
            url = redirect
            continue
        try:
            return service.save_image(UploadFile(file=BytesIO(content), filename='import-image'))
        except InvalidImageError as exc:
            raise ImageFetchError('Изображение не является корректным JPG, PNG или WebP') from exc
    raise ImageFetchError('Слишком много перенаправлений изображения')
