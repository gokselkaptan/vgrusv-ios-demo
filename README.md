# Family Connect — VgrusV iPhone/Android WebRTC Test

Public, standalone experimental browser client at **https://gokselkaptan.github.io/vgrusv-ios-demo/**, separate from the private VgrusV repository.

## What works in code (not yet verified on physical phones)

- Manual offer/answer pairing between two browser tabs/devices with WebRTC DataChannel.
- Send/receive plain UTF-8 text over the browser's encrypted WebRTC transport **when a peer connection opens**.
- Safari Add to Home Screen PWA shell, chat view, and VERDİ UI preview (real translation **not connected**).
- No account signup, cloud database, TURN relay, paid plan, or persistent message storage. Uses third-party public STUN endpoints only for ICE discovery.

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
