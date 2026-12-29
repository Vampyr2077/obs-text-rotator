# Тестовый сервер на Debian 13

Нужны свободные порты 80 и 443. Сначала проверьте, что их никто не занял:

    ss -tlnp | grep -E ':(80|443) '

Если команда что-то вывела, не устанавливайте Caddy до выяснения, чей это порт.

Проверьте, что DonationAlerts отвечает серверу (подойдёт любой HTTP-код, кроме блокировки 403 или таймаута):

    curl -sS -o /dev/null -w '%{http_code}\n' 'https://www.donationalerts.com/api/v1/token/widget?token=test'

Установка (из корня проекта на сервере, от root):

    apt update && apt install -y nodejs caddy
    mkdir -p /opt/obs-da
    cp -r server custom-goal /opt/obs-da/
    cp server/obs-da.service /etc/systemd/system/
    systemctl daemon-reload && systemctl enable --now obs-da

Без своего домена подойдёт `<IP через дефисы>.sslip.io`, например `203-0-113-5.sslip.io`.
Замените содержимое `/etc/caddy/Caddyfile` (если в нём уже есть ваши сайты, добавьте блок к ним):

    203-0-113-5.sslip.io {
        reverse_proxy 127.0.0.1:38742
    }

    systemctl reload caddy

Затем укажите `https://203-0-113-5.sslip.io` в файле `custom-goal/server-address.js`
на компьютере (`const DA_SERVER = "https://…";`, в git он не попадает) и проверьте с него:

    node tools/check-da-server.cjs https://203-0-113-5.sslip.io

Память: `systemctl status obs-da caddy`. Логи: `journalctl -u obs-da -f`.
Токены DA лежат в `/var/lib/obs-da/profiles.json` (доступ только службе и root).
Удаление после теста: `systemctl disable --now obs-da`.

Сервер опрашивает DA не чаще раза в 10 секунд. Чтобы посторонние не могли создавать полоски, задайте код приглашения:

    echo "INVITE_CODES=$(openssl rand -hex 16)" > /etc/obs-da.env
    chmod 600 /etc/obs-da.env
    systemctl restart obs-da

Тот же код впишите в `custom-goal/server-address.js` как `DA_INVITE`.
Несколько кодов перечисляются через запятую.
