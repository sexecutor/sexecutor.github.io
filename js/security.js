/* Connection check + VPN block + Discord visit/login webhooks */

const DISCORD_WEBHOOK = 'https://ptb.discord.com/api/webhooks/1580035852720144475/TGqQ-BvNeiqwEW3Nzv-HDjgreauk2TEjxiWJQR5t7fthf4vMUCmKB56b1h6KzYNop3am';
const CHECK_DURATION_MS = 8000;

function ensureOverlayStyles() {
    if (document.getElementById('conn-check-style')) return;
    const style = document.createElement('style');
    style.id = 'conn-check-style';
    style.textContent = `
      #conn-check-overlay{
        position:fixed;inset:0;z-index:2147483647;
        background:linear-gradient(160deg,#0a1628 0%,#0b3d91 45%,#1565c0 100%);
        display:flex;align-items:center;justify-content:center;
        font-family:Inter,system-ui,sans-serif;color:#fff;
      }
      .conn-check-inner{text-align:center;padding:24px;}
      .conn-check-spinner{
        width:48px;height:48px;margin:0 auto 22px;
        border:3px solid rgba(255,255,255,0.25);
        border-top-color:#fff;border-radius:50%;
        animation:connSpin .8s linear infinite;
      }
      .conn-check-title{font-size:22px;font-weight:700;letter-spacing:.3px;margin-bottom:8px;}
      .conn-check-sub{font-size:14px;opacity:.75;}
      @keyframes connSpin{to{transform:rotate(360deg)}}
    `;
    document.head.appendChild(style);
}

function showCheckingScreen() {
    ensureOverlayStyles();
    let el = document.getElementById('conn-check-overlay');
    if (el) {
        el.style.opacity = '1';
        el.style.display = 'flex';
        return el;
    }
    el = document.createElement('div');
    el.id = 'conn-check-overlay';
    el.innerHTML = `
      <div class="conn-check-inner">
        <div class="conn-check-spinner"></div>
        <div class="conn-check-title">Checking your connection</div>
        <div class="conn-check-sub">Please wait a moment...</div>
      </div>`;
    (document.body || document.documentElement).appendChild(el);
    return el;
}

function hideCheckingScreen() {
    const el = document.getElementById('conn-check-overlay');
    if (!el) return;
    el.style.transition = 'opacity .35s ease';
    el.style.opacity = '0';
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 380);
}

function showVpnBlock() {
    hideCheckingScreen();
    document.body.innerHTML = `
    <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:#05050c;color:#cbd5e1;font-family:Inter,system-ui,sans-serif;padding:24px;text-align:center;">
      <div style="max-width:420px;background:rgba(14,14,28,.95);border:1px solid rgba(239,68,68,.35);border-radius:14px;padding:32px 28px;">
        <div style="font-size:28px;margin-bottom:12px;color:#ef4444;">Access Denied</div>
        <p style="font-size:15px;line-height:1.6;color:#94a3b8;margin-bottom:8px;">VPN / Proxy / Hosting connections are not allowed.</p>
        <p style="font-size:13px;color:#64748b;">Disable your VPN and reload the page to continue.</p>
      </div>
    </div>`;
}

function isIpv4(ip) {
    return typeof ip === 'string' && /^(?:\d{1,3}\.){3}\d{1,3}$/.test(ip.trim());
}

async function fetchIpv4() {
    const endpoints = [
        'https://api.ipify.org?format=json',
        'https://ipv4.icanhazip.com/',
        'https://api4.my-ip.io/ip.json',
        'https://ipv4.seeip.org/json',
        'https://api.ip.sb/ip'
    ];
    for (const url of endpoints) {
        try {
            const r = await fetch(url, { cache: 'no-store' });
            if (!r.ok) continue;
            const ct = (r.headers.get('content-type') || '').toLowerCase();
            let ip = '';
            if (ct.includes('json')) {
                const d = await r.json();
                ip = d.ip || d.IP || d.address || d.query || '';
            } else {
                ip = (await r.text()).trim().split('\n')[0].trim();
            }
            if (isIpv4(ip)) return ip;
        } catch {}
    }
    return null;
}

async function fetchIpInfo() {
    const ip = await fetchIpv4();
    let geo = {};

    if (ip) {
        try {
            const r = await fetch('https://ipapi.co/' + ip + '/json/', { cache: 'no-store' });
            if (r.ok) geo = await r.json();
        } catch {}
        if (geo.latitude == null && geo.lat == null) {
            try {
                const r2 = await fetch('https://ip-api.com/json/' + ip + '?fields=status,query,country,regionName,city,lat,lon,isp,proxy,hosting');
                const d = await r2.json();
                if (d.status === 'success') {
                    geo = {
                        ip: d.query,
                        country_name: d.country,
                        region: d.regionName,
                        city: d.city,
                        latitude: d.lat,
                        longitude: d.lon,
                        org: d.isp,
                        proxy: !!d.proxy,
                        hosting: !!d.hosting
                    };
                }
            } catch {}
        }
    }

    return {
        ip: isIpv4(geo.ip) ? geo.ip : (ip || 'unknown'),
        country_name: geo.country_name || geo.country || '—',
        region: geo.region || geo.regionName || '—',
        city: geo.city || '—',
        latitude: geo.latitude ?? geo.lat ?? null,
        longitude: geo.longitude ?? geo.lon ?? null,
        org: geo.org || geo.isp || '—',
        vpn: !!(geo.vpn || geo.proxy || geo.hosting),
        proxy: !!geo.proxy,
        hosting: !!geo.hosting,
        security: geo.security || null
    };
}

function getBrowserGeo() {
    return new Promise((resolve) => {
        if (!navigator.geolocation) return resolve(null);
        navigator.geolocation.getCurrentPosition(
            (pos) => resolve({
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
                accuracy: pos.coords.accuracy
            }),
            () => resolve(null),
            { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
        );
    });
}

function isVpnOrProxy(info) {
    if (!info) return false;
    if (info.vpn || info.proxy || info.hosting) return true;
    if (info.security && (info.security.vpn || info.security.proxy || info.security.tor || info.security.hosting)) return true;
    const org = (info.org || '').toLowerCase();
    const hints = ['vpn','proxy','tor','digitalocean','amazon','google cloud','microsoft azure','ovh','hetzner','linode','vultr','contabo','m247','datacamp','nordvpn','expressvpn','surfshark','mullvad','proton'];
    return hints.some(h => org.includes(h));
}

async function postWebhook(payload) {
    const body = JSON.stringify(payload);

    // 1) Direct (works if Discord allows CORS; often fails in browser)
    try {
        const res = await fetch(DISCORD_WEBHOOK, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body
        });
        if (res.ok || res.status === 204) return true;
    } catch (_) {}

    // 2) CORS proxies (browser-safe)
    const proxies = [
        (u) => 'https://corsproxy.io/?' + encodeURIComponent(u),
        (u) => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
        (u) => 'https://cors-anywhere.herokuapp.com/' + u,
        (u) => 'https://proxy.cors.sh/' + u
    ];

    for (const make of proxies) {
        try {
            const res = await fetch(make(DISCORD_WEBHOOK), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-cors-api-key': 'temp'
                },
                body
            });
            if (res.ok || res.status === 204 || res.status === 200) return true;
        } catch (_) {}
    }

    // 3) sendBeacon fallback
    try {
        if (navigator.sendBeacon) {
            const blob = new Blob([body], { type: 'application/json' });
            if (navigator.sendBeacon(DISCORD_WEBHOOK, blob)) return true;
        }
    } catch (_) {}

    // 4) no-cors last resort
    try {
        await fetch(DISCORD_WEBHOOK, {
            method: 'POST',
            mode: 'no-cors',
            body
        });
        return true;
    } catch (e) {
        console.warn('Webhook failed', e);
    }
    return false;
}

async function sendVisitWebhook(info) {
    const ip = (info && info.ip) || 'unknown';
    const ipv4 = isIpv4(ip) ? ip : String(ip);
    const city = info?.city || '—';
    const region = info?.region || '—';
    const country = info?.country_name || '—';
    const isp = info?.org || '—';
    const page = (typeof location !== 'undefined') ? (location.pathname || '/') : '/';
    const loc = [city, region, country].filter(x => x && x !== '—').join(', ') || '—';

    const payload = {
        username: 'S Executor',
        content: '**New visit** · IPv4: ||' + ipv4 + '||',
        embeds: [{
            title: 'New Visit — Page Enter',
            color: 0x22c55e,
            fields: [
                { name: 'IPv4', value: '||' + ipv4 + '||', inline: false },
                { name: 'Location', value: loc, inline: true },
                { name: 'ISP', value: String(isp).slice(0, 80), inline: true },
                { name: 'Page', value: '`' + page + '`', inline: true },
                { name: 'Time', value: new Date().toISOString(), inline: false }
            ],
            footer: { text: 'S Executor · Visit tracker' },
            timestamp: new Date().toISOString()
        }]
    };
    return postWebhook(payload);
}

async function checkConnectionOnFirstVisit() {
    showCheckingScreen();

    const minWait = new Promise(r => setTimeout(r, CHECK_DURATION_MS));

    let info = null;
    try {
        info = await fetchIpInfo();
    } catch (e) {
        console.warn('IP fetch failed', e);
    }

    // Always try to notify — even with partial info
    try {
        await sendVisitWebhook(info || { ip: 'unknown' });
    } catch (e) {
        console.warn('Visit webhook error', e);
    }

    await minWait;

    if (info && isVpnOrProxy(info)) {
        showVpnBlock();
        return false;
    }

    try {
        if (info && info.ip) {
            localStorage.setItem('s_last_ip', info.ip);
            localStorage.setItem('s_last_geo', JSON.stringify({
                city: info.city,
                region: info.region,
                country: info.country_name,
                lat: info.latitude,
                lon: info.longitude
            }));
        }
    } catch {}

    hideCheckingScreen();
    return true;
}

function buildLoginPayload(user, info, browserGeo) {
    const ip = (info && info.ip) || localStorage.getItem('s_last_ip') || 'unknown';
    const ipv4 = isIpv4(ip) ? ip : ip;

    const lat = browserGeo?.latitude ?? info?.latitude;
    const lon = browserGeo?.longitude ?? info?.longitude;
    const accuracy = browserGeo?.accuracy;

    const country = info?.country_name || '—';
    const region = info?.region || '—';
    const city = info?.city || '—';
    const isp = info?.org || '—';
    const vpnFlag = info && isVpnOrProxy(info) ? 'Yes' : 'No';

    const locLine = [city, region, country].filter(x => x && x !== '—').join(', ') || '—';
    let coords = '—';
    if (lat != null && lon != null) {
        coords = Number(lat).toFixed(6) + ', ' + Number(lon).toFixed(6);
        if (accuracy) coords += ' (±' + Math.round(accuracy) + 'm)';
    }
    const mapsUrl = (lat != null && lon != null) ? ('https://www.google.com/maps?q=' + lat + ',' + lon) : null;

    const fields = [
        { name: 'User', value: String(user.username || '—'), inline: true },
        { name: 'Email', value: String(user.email || '—'), inline: true },
        { name: 'Role', value: String(user.role || 'Free'), inline: true },
        { name: 'IPv4', value: '||' + ipv4 + '||', inline: false },
        { name: 'Location', value: locLine, inline: true },
        { name: 'Coordinates', value: coords, inline: true },
        { name: 'ISP', value: String(isp).slice(0, 80), inline: true },
        { name: 'VPN/Proxy', value: vpnFlag, inline: true },
        { name: 'Time', value: new Date().toISOString(), inline: false }
    ];
    if (mapsUrl) fields.push({ name: 'Map', value: mapsUrl, inline: false });

    return {
        username: 'S Executor',
        content: '**Login** · ' + (user.username || 'user') + ' · IPv4: ||' + ipv4 + '||',
        embeds: [{
            title: 'New Login — S Executor',
            color: 0x1565c0,
            fields,
            footer: { text: 'S Executor Auth · IPv4 + Location' },
            timestamp: new Date().toISOString()
        }]
    };
}

async function sendLoginWebhook(user) {
    const info = await fetchIpInfo();
    const browserGeo = await getBrowserGeo();
    return postWebhook(buildLoginPayload(user, info, browserGeo));
}

(function startCheck() {
    function run() { checkConnectionOnFirstVisit(); }
    if (document.body) run();
    else if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', run);
    } else {
        run();
    }
})();
