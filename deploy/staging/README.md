# Изолированное staging «Бизнес Афиши»

Закрытое окружение для тестирования владельцем и партнёром. Не production.
Образы собираются из одного commit SHA вне VPS и переносятся готовыми. Сервер,
Caddy, DNS и firewall этим PR не меняются.

## Схема

```
интернет ─(будущий Caddy, HTTPS)─> nginx :8080 (Basic Auth на всё, X-Robots-Tag noindex)
                                     ├─ /            -> public (Next.js)
                                     ├─ /admin/      -> CRA из образа nginx
                                     ├─ /api/        -> backend (FastAPI), JWT проверяет backend
                                     └─ /static/uploads/ -> volume uploads (read-only)
сеть internal (internal: true, без выхода наружу): db, migrate, backend, public, nginx
сеть edge: только nginx; порт публикуется на 127.0.0.1:${STAGING_PORT}
```

Файлы: `docker-compose.staging.yml`, `.env.staging.example`, `nginx/` (слой поверх
образа проекта: пароль, noindex), `scripts/` (build-images, init-env, preflight,
backup, restore-check), `tests/staging-smoke.sh`.

- Свой Compose project, сети, тома `db_data` и `uploads`, своя БД `afisha_staging`.
  Подсеть задаётся в env и проверяется `preflight.sh` на пересечение. Фиксированный
  адрес Nginx лежит вне `ip_range`, который выдаётся остальным контейнерам.
- PostgreSQL и backend порты не публикуют. Nginx слушает `127.0.0.1` по умолчанию.
- Backend доверяет `X-Forwarded-*` только от точного IP Nginx (`STAGING_NGINX_IP`).
  Настройки локального gateway подсеть не доверяют и сюда не копировались.
- `SITE_URL` пуст: meta noindex, `robots.txt` Disallow, sitemap 503. `AD_ENABLED=false`,
  ID блоков нет. Реальные данные не использовать, тестовые записи называть `[ТЕСТ] …`.
- Лимиты памяти/CPU/pids, ротация логов 10 MB x 3, `restart: unless-stopped`.

## Доступ

Весь сайт, включая **каждый** `/api/*`, закрыт Basic Auth. Наличие `Bearer` или
`X-Afisha-Admin-Authorization` само по себе доступ не открывает. Staging-сборка CRA
передаёт JWT во втором заголовке; после Basic-проверки Nginx передаёт его FastAPI
как `Authorization`. Обычная production-сборка CRA продолжает использовать Bearer.
Для внешнего доступа необходим HTTPS; предпочтителен дополнительный VPN/Tailscale.

## Первоначальная установка (только после отдельного разрешения на VPS)

`staging-deploy.yml` обновляет **уже существующий** staging; первый запуск
выполняется отдельно через `bootstrap-release.sh`. На VPS 4VPS с 1 vCPU,
961 MiB RAM и 4.4 GiB свободного диска успех не гарантирован. Скрипт измеряет
ресурсы, Docker filesystem, swap I/O, OOM и состояние `club-bot`/`club-caddy-1`
до загрузки образов и между этапами. Если резерва нет, он прекращает установку.
Порты 80/443 и конфигурацию Caddy он не меняет.

```bash
# На отдельной сборочной машине, из утверждённого полного SHA (linux/amd64):
deploy/staging/scripts/build-images.sh "$SHA" --platform linux/amd64
docker save "afisha-staging/backend:$SHA" "afisha-staging/public:$SHA" "afisha-staging/nginx:$SHA" | gzip -1 > afisha-release.tgz
sha256sum afisha-release.tgz > afisha-release.tgz.sha256
# Передать архив, checksum и файлы deploy/staging по проверенному SSH-каналу.
# Не публиковать архив или .env как GitHub artifact.

# На VPS: каталог релиза строго /tmp/afisha-staging-$SHA (mode 700);
# .env.staging и secrets/ существуют только в отдельном deploy/staging.
cd /путь/к/deploy/staging
scripts/init-env.sh "$SHA" tester    # один раз; пароли только в secrets/bootstrap-credentials.txt
# Проверить .env.staging: отдельная подсеть, 127.0.0.1:18080, staging image tags.
# Не запускать init-env.sh и не выводить пароли в логах Actions.
read -r -s -p 'Basic gate password: ' GATE_PASS; echo
printf '%s\n' "$GATE_PASS" | bash scripts/bootstrap-release.sh "$SHA" "$PWD" "/tmp/afisha-staging-$SHA" tester -
unset GATE_PASS
# Только после успешного bootstrap: backup и проверка восстановления.
scripts/backup.sh "$PWD/backups"
scripts/restore-check.sh "$(ls -dt backups/*/ | head -1)"
```

Перед первым запуском подтвердить свободный порт 18080, отдельную подсеть Docker,
read-only доступ к release checksum, права `.env.staging` 600 и htpasswd 644
в закрытом каталоге `secrets` 700. `bootstrap-release.sh` откажет, если staging
уже существует. Успешный запуск оставляет контейнеры работающими; ошибки после
старта останавливают только staging, сохраняя тома, данные и образы. При ошибке
миграции автоматический downgrade не выполняется. Снять backup также вне VPS.

Открыть: `http://127.0.0.1:${STAGING_PORT}/`, браузер спросит логин/пароль доступа.
Админка: `/admin/login` (`ADMIN_USERNAME`/`ADMIN_PASSWORD` из `.env.staging`).
Секреты лежат только в `.env.staging` и `secrets/` (оба в `.gitignore`, права 600).

## Обновление

Ручной GitHub Actions workflow `.github/workflows/staging-deploy.yml` подготовлен,
но не запускается без защищённого GitHub Environment `staging` (required reviewers),
SSH-ключа, закреплённого `known_hosts`, gate-credentials и `STAGING_DIR`. Он принимает
полный SHA из `master` только после успешного `Application checks` на том же SHA.
`HOST`, `USERNAME`, `PASSWORD` уже добавлены владельцем; `PASSWORD` workflow не использует.
Дополнительно нужны secrets `STAGING_SSH_PRIVATE_KEY`, `STAGING_SSH_KNOWN_HOSTS`,
`STAGING_GATE_USER`, `STAGING_GATE_PASSWORD`; environment variable `STAGING_DIR`
(абсолютный путь к `deploy/staging` на выделенном staging-сервере). Значение
`STAGING_SSH_KNOWN_HOSTS` следует получить и сверить по независимому каналу, а не
доверять первому `ssh-keyscan`. На сервере заранее должны быть приватная
`.env.staging` с правами 600, `secrets/staging.htpasswd`, работающий отдельный
staging Compose-проект и Docker/Compose; SSH-пользователь должен иметь только
необходимый доступ к этому проекту и Docker. Первый Run workflow возможен после
проверки этих условий и плана ingress в `CADDY_INGRESS_PLAN.md`.

Workflow собирает linux/amd64 на runner, сверяет SHA256 архива на сервере,
создаёт backup, затем обновляет только staging. Smoke после запуска проверяет
Basic gate, публичные маршруты и API. При сбое и неизменной ревизии Alembic
возвращаются старые образы; если ревизия изменилась или неизвестна, сервисы
остаются остановленными для восстановления из backup без `alembic downgrade`.

1. `scripts/backup.sh`, скопировать каталог бэкапа за пределы хоста.
2. Собрать и загрузить новые образы, поменять три `*_IMAGE` в `.env.staging`.
3. `$C up -d` пересоздаёт только изменившиеся сервисы; `migrate` применит Alembic до head
   нового образа (0009 сейчас, 0010 после PR-18). Тома не затрагиваются.
4. `tests/staging-smoke.sh`.

## Откат

- Приложение, схема не менялась: вернуть прежние `*_IMAGE`, `$C up -d`.
- Миграция не совместима с прежним образом: остановить `backend public nginx`,
  восстановить БД из бэкапа (ниже) и вернуть прежние образы. `alembic downgrade`
  использовать только после проверки: downgrade 0009 удаляет статьи.

## Резервные копии и восстановление

```bash
scripts/backup.sh /путь/backups        # db.dump (pg_dump -Fc), uploads.tar, alembic_revision.txt, SHA256SUMS
scripts/restore-check.sh /путь/backups/<метка>   # проверка в одноразовом postgres:17, стек не трогает
```

Восстановление в работающий staging (только после остановки приложения, с отдельного
разрешения, потому что это перезапись данных):

```bash
$C stop backend public nginx
$C exec -T db psql -U afisha -d postgres -c "DROP DATABASE afisha_staging" -c "CREATE DATABASE afisha_staging"
$C exec -T db pg_restore -U afisha -d afisha_staging --no-owner < backups/<метка>/db.dump
# uploads: распаковать uploads.tar в том ${COMPOSE_PROJECT_NAME}_uploads через одноразовый контейнер
$C up -d
```

Бэкап снимать до каждого обновления и хранить вне сервера. Успешность восстановления
подтверждает только `restore-check.sh`, наличие файла её не доказывает.

## Логи и состояние

```bash
$C ps
$C logs --tail 100 -f backend        # также: nginx, public, db, migrate
docker stats --no-stream $($C ps -q)
```

Запрещено: `down -v`, `system prune`, `volume prune`, удаление чужих сетей/томов.
Остановка staging: `$C down` (тома сохраняются).

## Что нужно для реального VPS

На текущем 4VPS возможен только осторожный пробный запуск после измерения
реальных ресурсов: 1 vCPU, 961 MiB RAM, около 566 MiB MemAvailable, 511 MiB swap
(около 203 MiB занято), 4.4 GiB диска на последней проверке владельца.
`club-bot` и `club-caddy-1` должны остаться работающими. Если preflight или
поэтапный контроль покажут нехватку ресурсов, остановить эксперимент и
проверить фактические метрики до решения о тарифе. Для внешнего доступа нужны
домен и HTTPS; для схемы Caddy → Nginx отдельная доработка доверия
(`STAGING_BIND`, exact-IP trust Caddy в Nginx, очистка forged headers, проверка
rate-limit `/admin/login`) и план изменения Caddy с откатом. Все эти шаги требуют
отдельного согласования.
