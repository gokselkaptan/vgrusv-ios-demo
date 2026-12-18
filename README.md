# Family Connect — v1.0 ALFA (experimental)

**Versioned test URL:** https://gokselkaptan.github.io/vgrusv-ios-demo/family-v1.html

**Stable previous test:** https://gokselkaptan.github.io/vgrusv-ios-demo/relay.html (v0.9 remains unchanged)

## Implemented in v1.0 alpha
- Persisted **device-local ECDSA P-256 identity** via IndexedDB non-extractable signing key, with manual fingerprint comparison and local peer approval. This is NOT an authenticated server-side family account and does not verify real-world identities.
- Encrypted AES-GCM MQTT messages on the existing EMQX **public test broker**, plus ECDSA signatures and public-key verification. Anyone holding the full private invitation URL has the room secret; manual device approval only gates local client display and does not revoke knowledge of that secret. In case of compromise, create a new room.
- Up to 100 encrypted chat envelope records persisted **locally per room** in browser localStorage, decrypted using the secret contained in the invitation URL fragment. Not synchronized; browser storage clearing removes history. Device browser/local storage compromise may expose the URL/key.
- Encrypted **delivered** receipt sent when an approved recipient's browser decrypts a message. **Read** receipt is only sent when recipient explicitly taps **Okundu bildir**. No QoS1/2 guarantee, no offline inbox or guaranteed receipt.
- Optional browser-native Translator API for supported browsers/models and **explicit, consent-based** Google Translate fallback. Real VERDİ translation service is not connected. The external fallback transmits typed text to Google when authorized.
- Separate **Jitsi Meet links** for voice/video; third-party service may require initiator authentication, and handles camera/microphone and communications. Calls are NOT hosted in or secured by Family Connect.

## Two-device test protocol
1. Open v1.0 alpha on Samsung Chrome. Tap Yeni test odası oluştur.
2. Share the complete invitation **privately** with iPhone Safari.
3. When both devices become visible, compare the peer's fingerprint using an independent trusted channel. **Each device** taps Bu cihazı onayla.
4. After approval, send harmless test messages. A received message should show the delivered status on the sender, and a recipient can tap Okundu bildir for a manual read receipt.
5. Close/reopen the same invite link to verify local history persists on that device. Nothing is synchronized across devices or delivered offline.
6. Check local translation compatibility on each device; Safari may show not supported. Test third-party Jitsi call links only with informed consent.

## Security cautions and production blockers
**Do not send sensitive or personal material in this prototype.** The public broker is explicitly for tests, not production. The crypto design and signatures have not received independent security review. Device fingerprint approval is NOT real user account authentication. Public invite holders can decrypt traffic regardless of local approval. There is no server-based access control, identity recovery, online revocation, reliable offline delivery, storage retention policy or audited E2EE. Calls and permitted external translations go to third-party services.

Production work requires a properly secured broker/backend with authenticated users and access controls, server-enforced revocation, key rotation, durable delivery/inbox, secure cross-device history synchronization, independent security audit and a supported translation/communications service. No paid vendor, account, Apple Developer license, or third-party deployment has been provisioned.

---

# Family Connect — VgrusV test platform

## v0.9: independent cross-network chat trial

**Test URL:** https://gokselkaptan.github.io/vgrusv-ios-demo/relay.html

The old WebRTC/manual-SDP P2P prototype remains at the root URL, unchanged except a link to this test page.

v0.9 uses a **public EMQX MQTT demo broker** at `wss://broker.emqx.io:8084/mqtt` as an intermediary for two browsers across different networks. This is explicitly a **public testing facility, NOT production infrastructure**. It requires no Apple Developer subscription, account setup or paid relay. It can be unavailable, rate-limited or removed without notice. It has no authentication or durable queue.

The app creates a random 256-bit room key on the creator's device, shares it only in the invitation URL fragment (`#room=...`), derives a topic from SHA-256(key), and uses browser WebCrypto AES-GCM with a fresh 96-bit IV for each message and topic as additional authenticated data. The broker sees only encrypted message bodies, topic and network metadata, not plaintext. Anyone who obtains the full invitation link can enter the room and decrypt or impersonate participants. There is **no verified identity binding, audited E2EE, forward secrecy, message receipt, inbox, history or offline delivery**. Never exchange sensitive or personal content in this demo.

### Two-phone test

1. On Samsung Chrome open the test URL and select **Yeni test odası oluştur**.
2. Share the **full invitation link** privately with iPhone user. It is a secret; do not post it publicly.
3. iPhone Safari opens that invitation; both phones should show the green **Mesaj aktarım sunucusuna bağlandı** message. They need not be on the same Wi-Fi.
4. Both devices must stay in the foreground, internet connected. Send **a harmless test message** such as “Merhaba, görüyor musun?” and check whether it appears on the other screen.
5. The public test broker only carries live messages (QoS0); if either phone is offline/suspended, messages can be lost. Delivery is not acknowledged. The "sent" bubble confirms only local publish attempt.
6. If a browser cannot connect to port 8084, it displays an error and reconnects; some mobile networks may block that port.

**Next step for a real family product:** Replace the public broker with a company-controlled or properly provisioned service supporting identities, permission enforcement, revocation, end-to-end verified identity, authenticated encryption, offline delivery and secure message retention. Provisioning external accounts or any billing remains out of scope unless user approves.

---

# Family Connect — VgrusV iPhone/Android WebRTC Test (v0.7)

Public, standalone experimental browser client at **https://gokselkaptan.github.io/vgrusv-ios-demo/**, separate from the private VgrusV repository.

## What works in code (not yet verified on physical phones)

- Manual offer/answer pairing between two browser tabs/devices with WebRTC DataChannel.
- Send/receive plain UTF-8 text over the browser's encrypted WebRTC transport **when a peer connection opens**.
- Safari Add to Home Screen PWA shell, chat view, and VERDİ UI preview (real translation **not connected**).
- No account signup, cloud database, TURN relay, paid plan, or persistent message storage. Uses third-party public STUN endpoints only for ICE discovery.

## v0.7 — app refresh and clipboard recovery

The web UI now has a **Güncellemeleri kontrol et** button that rechecks the service worker and loads the latest version. This refresh resets any active unsaved WebRTC pairing (with confirmation). The Android original inviter can use **Panodan yanıtı al** after copying the iPhone answer link; when clipboard permission is unavailable, paste into the text field manually. The app shell cache key is v7, avoiding reliance on stale v6 assets. If the hosting site itself returns 404, GitHub Pages settings and deployment must still be checked; UI-level recovery cannot guarantee public hosting availability.

## v0.5 — emoji-labeled invite links (no additional server)

The older base64 WebRTC SDP pairing codes are still available in an expandable legacy section. The new interface packages those *same full codes* into a **long HTTPS URL fragment** (`#fc=offer...` or `#fc=answer...`) and shows a four-emoji visual label. The emoji label is just a compact **non-authenticating identifier**, not the signaling data, a cryptographic verification code, or a secret.

1. Android creates an offer and shares the **invite link** privately.
2. iPhone opens the invitation in Safari; the browser imports the offer automatically and produces an **answer link**.
3. iPhone sends that answer link privately to Android.
4. Android returns to its **original, still-open session**, pastes the answer URL into the incoming-code field, and taps **Gelen kodu uygula**.
5. The devices can exchange live messages only if WebRTC reports **Bağlandı**.

Opening the answer URL in a *fresh* tab does **not** restore the original Android offer. The app deliberately keeps no cloud room or server-side code store. Links may be long and some messaging clients may truncate them; use the fallback full-code flow when required. Share links only with the intended peer. URL fragments aren't transmitted in ordinary HTTP requests to GitHub Pages but the messaging provider and recipient can see the full shared URL, including SDP/ICE network information. Links are ephemeral session material and must not be posted publicly.

A genuinely **short** 4-emoji room code that resolves automatically across the internet would require a signaling/lookup service and identity/security design. It is not implemented here.

## First two-phone test (different internet networks, STUN experiment)

1. Open the HTTPS address on iPhone Safari and Android Chrome, including on **different Wi-Fi or mobile data connections**. Keep both browsers in the foreground whenever possible; backgrounding may interrupt the session.
2. Phone A selects **1 · Davet oluştur**. After its code appears, copy it and send it to Phone B through an **existing trusted messaging channel** (e.g. direct WhatsApp).
3. Phone B selects **2 · Davete katıl**, pastes A's entire code into “Diğer telefondan gelen kod” and chooses **Gelen kodu uygula**.
4. Phone B copies the **new answer code** and sends it back to Phone A.
5. Phone A pastes B's answer code and presses **Gelen kodu uygula**.
6. Only when both screens display **Bağlandı** should either person press **Mesaj gönder**. The test stops when a page closes, sleeps, or connectivity fails; reconnect by creating new codes.

A and B's long pairing codes can contain local/network addresses and ICE candidates. **Never publish them in screenshots, public issues, or group chats.** This is an experimental unverified prototype with **no application-level identity verification**. Exchange codes only with the intended person through a trusted channel, and do not send confidential messages until real security review.

### Technical limitations

- ICE uses Google-hosted public STUN servers (`stun.l.google.com:19302` and `stun1.l.google.com:19302`) to attempt NAT traversal across different networks. These servers receive network metadata such as your public IP when contacted. There is **no TURN relay**. Carrier-grade NAT, symmetric NAT, router firewalls, blocked UDP, mobile browser sleep and network isolation may prevent connection. Never interpret accepting an SDP code as a successful connection; wait for **Bağlandı** on both devices.
- The WebRTC transport uses DTLS, but there is no verified user identity, E2EE key verification, message delivery acknowledgement, receipt sync, persistence, offline delivery, push notifications, attachments, native BLE, or video/voice calls.
- Exchanging codes requires a second channel; this is **not** the intended final UX.
- VERDİ language selector is only a placeholder; **no translation is performed**.
- No telemetry, third-party SDK, or app secrets. Code and UI are public.

## Publishing

In repository Settings → Pages, select `Deploy from a branch`, `main`, `/(root)`. Check the Pages workflow for green success; the address works only after deployment. On iPhone, open in Safari → Share → Add to Home Screen.

## Costs

The public GitHub Pages static site needs no Apple Developer Program subscription and no paid hosting account. We have not provisioned TURN or other billable services. Public STUN infrastructure is supplied by a third party without a service-level guarantee and can change.

## Next steps

Test on two real devices, add an opt-in free/proper signaling method with a threat model, durable delivery, identity verification, and a native BLE bridge when feasible without increasing costs or exposing private code.
