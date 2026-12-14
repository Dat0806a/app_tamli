# SYSTEM AUDIT REPORT — LUCKYDREAM PSYCHOLOGICAL WEB APP & REAL-TIME AI VOICE AGENT

**Ngày thực hiện Audit:** 2026-12-05  
**Phạm vi:** Toàn bộ mã nguồn tại `c:\Users\Admin\Downloads\APP_TAMLI` (17 tệp tin)  
**Trạng thái chỉnh sửa mã nguồn:** Không có bất kỳ thay đổi nào đối với mã nguồn, giao diện, API hay dữ liệu hiện có (chỉ tạo báo cáo này).  
**Lưu ý kiểm chứng (Verification Scope):** Kiểm tra tĩnh toàn bộ mã nguồn (`index.html`, `app.js`, `style.css`), kiểm tra cấu trúc tệp tin, và kiểm tra cú pháp JavaScript (`node --check app.js`) đã được thực hiện trực tiếp. Kiểm thử trình duyệt trực tiếp qua Chrome DevTools (`browser` subagent) gặp lỗi không tìm thấy `DevToolsActivePort` (Chrome remote debugging chưa bật), do đó các hạng mục cần chạy trình duyệt thực tế và thiết bị di động được đánh dấu **`NOT VERIFIED`**.

---

## 1. Executive Summary

Dự án **LuckyDream** hiện tại là một **Frontend Prototype tĩnh (Static Web UI Prototype)** được xây dựng thuần bằng HTML5, CSS3 và Vanilla JavaScript (`index.html`, `app.js`, `style.css`), **chưa phải là một ứng dụng AI tâm lý hoàn chỉnh** và **chưa có bất kỳ thành phần Backend, Database hay AI Model thực tế nào**.

Giao diện người dùng được đầu tư thẩm mỹ tốt (Glassmorphism tối giản, chuyển cảnh video nền dual-buffer, 3 chủ đề nhân vật *Ngôi Sao*, *An Nhiên*, *Minh Triết*, modal onboarding lần đầu). Tuy nhiên, bên dưới lớp giao diện đó:
- **Không có AI Agent:** Toàn bộ "trí tuệ" của chatbot chỉ là một mảng `responses` chứa **6 câu trả lời soạn sẵn (hardcoded)** cho mỗi nhân vật (`app.js:23-73`), được chọn ngẫu nhiên bằng `Math.random()` (`app.js:833-834`).
- **Lời nói người dùng bị bỏ qua hoàn toàn:** Hàm `setupSpeechRecognition()` truyền `userSpeech` vào `handleUserFinishedSpeaking(userSpeech)` (`app.js:765`), nhưng định nghĩa `function handleUserFinishedSpeaking()` (`app.js:819`) không nhận tham số và vứt bỏ hoàn toàn nội dung người dùng vừa nói.
- **Không có Real-time Voice AI:** Hệ thống chỉ gọi Web Speech API turn-based (`SpeechRecognition` với `continuous = false`, `interimResults = false` tại `app.js:756-757`) và `window.speechSynthesis` (`app.js:837-856`). Không có `getUserMedia`, `AudioWorklet`, WebRTC, WebSocket, VAD, barge-in tự động, hay xử lý tiếng vọng (AEC).
- **Thiếu hụt nghiêm trọng an toàn tâm lý (P0):** Ứng dụng tự nhận `"Không gian trị liệu & Lắng nghe cảm xúc"` (`index.html:348`) và `"Được chứng nhận bởi không gian tâm lý LuckyDream"` (`index.html:454`) nhưng không có tuyên bố miễn trừ trách nhiệm y tế, không có cơ chế phát hiện khủng hoảng/tự hại, không có đường dây nóng khẩn cấp, và một số câu mẫu còn tạo sự gắn bó cảm xúc quá mức với AI (`app.js:29, 48`).

### Bảng tổng hợp chấm điểm hiện trạng (Thang 100)

| STT | Hạng mục đánh giá | Điểm (/100) | Tiêu chí đánh giá | Bằng chứng & Lý do cho điểm |
|---:|---|---:|---|---|
| 1 | **Frontend UI/UX & Responsive** | **72 / 100** | Thẩm mỹ, cấu trúc layout, dual-buffer video, responsive desktop/tablet/mobile, khả năng truy cập (a11y), hiệu năng tải | UI/UX đẹp, 3 theme động (`style.css:971-1100`), responsive breakpoints `860px`/`720px`/`375px` (`style.css:2223-2378`), `prefers-reduced-motion` (`style.css:2381`). Trừ điểm do `bg.mp4` nặng **13.66 MB**, dead CSS/DOM (`header-companion-pill`, `pillCharTitle`), `user-scalable=no` (`index.html:5`), `aria-hidden="true"` che mất `#speechBubble` (`index.html:99`), và chưa kiểm chứng runtime trên trình duyệt (`NOT VERIFIED`). |
| 2 | **Backend & API Architecture** | **0 / 100** | Kiến trúc server, REST/WS/WebRTC signaling, auth, session, xử lý đồng thời, error handling | Không tồn tại bất kỳ tệp backend, server, API endpoint hay signaling nào trong repository. |
| 3 | **Database & Conversation Memory** | **5 / 100** | Schema DB, hồ sơ người dùng, lịch sử chat, trạng thái cảm xúc, short/long-term memory, xóa dữ liệu | Chỉ lưu duy nhất 1 khóa `luckydream_selected_character` trong `localStorage` (`app.js:504, 939`). Không lưu cài đặt âm thanh, không lưu lịch sử hội thoại, không có DB. |
| 4 | **Current AI Agent System** | **8 / 100** | LLM provider, system prompt, context window, streaming, tool calling, cá nhân hóa, fallback | Chỉ có metadata nhân vật (`CHARACTERS`) và 18 câu tĩnh (`app.js:10-74`). Có khung state machine UI 4 trạng thái (`idle`, `listening`, `processing`, `speaking`), nhưng không gọi bất kỳ LLM nào và vứt bỏ `userSpeech`. |
| 5 | **Real-Time Voice AI Readiness** | **12 / 100** | Full-duplex, real-time audio stream, VAD, turn detection, barge-in, AEC/NS, live transcript, reconnection | Có sẵn UI pulse/visualizer (`style.css:398-698`), Web Audio API (`playDreamChime`, `startAmbientHum`), và skeleton state machine. Tuy nhiên hoàn toàn thiếu `getUserMedia`, `AudioWorklet`, WebRTC/WS streaming, VAD, barge-in tự động, AEC/NS và reconnect. |
| 6 | **Security & Privacy Posture** | **18 / 100** | Bảo vệ secrets, auth/authz, bảo vệ XSS/injection, consent thu âm, CSP, chính sách dữ liệu | Điểm cộng nhỏ: không lộ API key (vì chưa tích hợp API) và dùng `textContent` (`app.js:464, 739`) thay vì `innerHTML`. Trừ nặng vì không có auth, không có mic consent/privacy policy, không có CSP, không lưu/xóa dữ liệu đúng chuẩn, không có cơ chế bảo vệ prompt injection. |
| 7 | **Psychological Safety & Ethics** | **10 / 100** | Đồng cảm an toàn, phát hiện khủng hoảng/tự hại, hotline khẩn cấp, không chẩn đoán, chống phụ thuộc cảm xúc | Có giọng văn ấm áp trong câu mẫu, nhưng không có bộ lọc khủng hoảng, không có hotline, có câu tuyên bố "Được chứng nhận..." gây hiểu lầm (`index.html:454`), không có disclaimer phi y tế, có câu mẫu khuyến khích phụ thuộc cảm xúc (`app.js:29, 48`). |
| 8 | **Engineering Quality & Testing** | **15 / 100** | Build, lint, type checking, unit/e2e test, quản lý state/timer, dead code | `node --check app.js` đạt `EXIT:0`, code chia section rõ ràng. Tuy nhiên không có `package.json`, không có test/lint/CI, có lỗi rò rỉ `OscillatorNode` (`app.js:195-225`), timer race condition (`app.js:823, 864, 871`), dead code (`pillCharTitle`, `speechGreeting`, `voiceRate`), và ~3.3 MB ảnh screenshot thừa trong repo. |
| — | **Tổng điểm mức độ sẵn sàng (Weighted Readiness)** | **17 / 100** | Mức độ hoàn thiện cho sản phẩm Web App Tâm Lý tích hợp Real-Time Voice AI | **NO-GO** cho triển khai thực tế. Hệ thống hiện tại chỉ là **UI Mockup / Interactive Prototype** cần xây dựng lại toàn bộ tầng Backend, AI Safety, Database và Real-Time Voice Pipeline. |

---

## 2. Tổng quan kiến trúc hiện tại

Hệ thống hiện tại vận hành hoàn toàn ở phía trình duyệt (**100% Client-Side Static Site**):
- **Tầng trình bày (Presentation Layer):** Một trang HTML duy nhất (`index.html`) chia làm:
  1. Lớp nền video kép (`#videoContainer` gồm `#bgVideoA` và `#bgVideoB` tại `index.html:31-59`) tạo hiệu ứng cross-dissolve lặp vô hạn.
  2. Lớp giao diện phủ (`div.ui-layer` tại `index.html:62-159`) gồm Header (logo trung tâm, nút Cài đặt, nút Thông báo), vùng trung tâm (`character-focus-zone` chứa `#speechBubble`), và Footer (`#micBtn` với visualizer âm thanh).
  3. Ba lớp Modal/Overlay: Cài đặt (`#settingsModal`), Thông báo (`#notifModal`), và Chọn bạn đồng hành (`#characterSelectModal`).
- **Tầng điều khiển (Client Controller):** Tệp `app.js` (964 dòng) chứa toàn bộ logic trong sự kiện `DOMContentLoaded`: dữ liệu tĩnh nhân vật, hiệu ứng âm thanh Web Audio API, engine chuyển video kép, quản lý theme/modal, và máy trạng thái giả lập hội thoại giọng nói.
- **Tầng Backend & Persistence:** **Không tồn tại.** Dữ liệu duy nhất được lưu giữa các phiên tải trang là ID nhân vật đã chọn trong `localStorage` (`luckydream_selected_character`).

---

## 3. Technology Stack

| Thành phần | Công nghệ / Phiên bản hiện tại | Bằng chứng trong mã nguồn | Ghi chú |
|---|---|---|---|
| **Markup** | HTML5 (`<!DOCTYPE html>`, `lang="vi"`) | `index.html:1-2` | Không dùng template engine |
| **Styling** | CSS3 thuần (CSS Variables, Flexbox, Grid, `backdrop-filter`, Keyframes, `mask-composite`) | `style.css:1-2389` | Không dùng preprocessor (SCSS) hay framework (Tailwind) |
| **Scripting** | Vanilla JavaScript (ES6+, DOM API, `localStorage`) | `app.js:1-964` | Kiểm tra cú pháp bằng Node `v24.18.0` (`node --check app.js` -> `EXIT:0`) |
| **Typography** | Google Fonts — `Plus Jakarta Sans` (weights 300, 400, 500, 600, 700) | `index.html:13-15` | Phụ thuộc CDN bên ngoài (`fonts.googleapis.com`) |
| **Audio SFX / Ambient** | Web Audio API (`AudioContext` / `webkitAudioContext`, `OscillatorNode`, `GainNode`) | `app.js:136-225` | Dùng cho tiếng chuông chime và sóng nền `174 Hz` |
| **Speech Input (STT)** | Web Speech API (`window.SpeechRecognition \|\| window.webkitSpeechRecognition`) | `app.js:751-780` | `lang = 'vi-VN'`, `continuous = false`, chỉ chạy tốt trên Chromium |
| **Speech Output (TTS)** | Web Speech Synthesis API (`window.speechSynthesis`, `SpeechSynthesisUtterance`) | `app.js:134, 837-859` | Phụ thuộc giọng đọc cài đặt trên OS người dùng |
| **Haptics** | Vibration API (`navigator.vibrate`) | `app.js:227-235` | Không hỗ trợ trên iOS Safari |
| **Framework / Build / Test** | **Không có** | Không có `package.json`, `tsconfig`, `vite.config`, test runner | Môi trường máy audit có sẵn Python `3.13.7` và Node `v24.18.0` nhưng repo không sử dụng |
| **Backend / Database / AI SDK** | **Không có** | Không có thư mục `server/`, `api/`, `db/`, không có `fetch`/WS/WebRTC | Cần xây dựng mới 100% |

---

## 4. Repository Structure

Toàn bộ repository `c:\Users\Admin\Downloads\APP_TAMLI` chỉ gồm **17 tệp tin** ở thư mục gốc (không có thư mục con, không có `.git`, không có `.env`):

```text
APP_TAMLI/
├── index.html               (23,103 bytes | 467 lines)  — Cấu trúc HTML, modals, video dual-buffer, nút mic
├── app.js                   (33,580 bytes | 964 lines)  — Toàn bộ logic UI, video engine, Web Audio & mock voice flow
├── style.css                (56,089 bytes | 2,389 lines)— Design system, 3 character themes, glassmorphism, responsive
├── bg.mp4                   (13,660,594 bytes | ~13.0 MB)— Video nền nhân vật Ngôi Sao (mặc định tải ngay lúc đầu)
├── bg1.mp4                  (3,358,665 bytes | ~3.2 MB) — Video nền nhân vật Nam (Minh Triết)
├── bg2.mp4                  (3,500,147 bytes | ~3.3 MB) — Video nền nhân vật Nữ (An Nhiên)
├── bg_poster.jpg            (255,299 bytes)             — Poster video Ngôi Sao
├── poster_female.jpg        (127,245 bytes)             — Poster video An Nhiên
├── poster_male.jpg          (154,691 bytes)             — Poster video Minh Triết
├── thumb_star.jpg           (33,176 bytes)              — Avatar Ngôi Sao
├── thumb_female.jpg         (42,279 bytes)              — Avatar An Nhiên
├── thumb_male.jpg           (40,267 bytes)              — Avatar Minh Triết
├── logo_white.png           (42,127 bytes)              — Logo trắng trên header
├── logo.jpg                 (10,802 bytes)              — Logo badge trong modal chọn nhân vật & bubble meta
├── img123.png               (1,940,749 bytes)           — [KHÔNG THAM CHIẾU] Ảnh tài nguyên chưa được dùng trong code
├── screenshot_desktop.png   (981,528 bytes)             — [KHÔNG THAM CHIẾU] Ảnh chụp màn hình tham khảo desktop
└── screenshot_mobile.png    (426,445 bytes)             — [KHÔNG THAM CHIẾU] Ảnh chụp màn hình tham khảo mobile
```

---

## 5. System Architecture Diagram

### Kiến trúc hệ thống hiện tại (As-Is)

```mermaid
flowchart TB
    subgraph Client["Trình duyệt người dùng (100% Client-Side Static App)"]
        UI["index.html + style.css<br/>(Video Dual-Buffer, Modals, Mic UI)"]
        CTRL["app.js Controller<br/>(Theme, Sound FX, State Machine)"]
        LS[("localStorage<br/>luckydream_selected_character")]
        MOCK[("CHARACTERS.responses<br/>18 câu trả lời tĩnh hardcoded")]
        WSA_STT["Browser SpeechRecognition<br/>(vi-VN, non-continuous)"]
        WSA_TTS["Browser speechSynthesis<br/>(OS TTS Voices)"]
        WEBAUDIO["Web Audio API<br/>(Chime & 174Hz Oscillator)"]

        UI <--> CTRL
        CTRL <--> LS
        CTRL --> MOCK
        CTRL <--> WSA_STT
        CTRL --> WSA_TTS
        CTRL --> WEBAUDIO
    end

    GF["Google Fonts CDN<br/>(Plus Jakarta Sans)"] -.->|"HTTPS CSS/Font"| UI

    BACKEND["Backend / API Server<br/>[KHÔNG TỒN TẠI]"]
    DB[("Database & Memory<br/>[KHÔNG TỒN TẠI]")]
    LLM["AI / LLM / Voice Engine<br/>[KHÔNG TỒN TẠI]"]

    CTRL -.-x|"Không có kết nối"| BACKEND
    BACKEND -.-x DB
    BACKEND -.-x LLM
```

---

## 6. Current AI Agent Architecture

Dựa trên kiểm tra toàn bộ mã nguồn `app.js` và `index.html`:

| Thuộc tính AI Agent | Trạng thái thực tế trong mã nguồn | Bằng chứng |
|---|---|---|
| **AI Model & Nhà cung cấp** | **Không có.** Không sử dụng OpenAI, Gemini, Anthropic hay bất kỳ API AI nào. | Không tồn tại `fetch`, `WebSocket`, `EventSource`, SDK hay URL endpoint nào trong `app.js`. |
| **Cách Frontend giao tiếp với AI** | **Giao tiếp giả lập cục bộ (Local Mock).** `respondAsLuckyDream()` lấy ngẫu nhiên 1 phần tử từ mảng tĩnh `CHARACTERS[activeCharacterId].responses`. | `app.js:828-835`, `app.js:23-73`. |
| **System Prompt & Cấu hình hành vi** | **Không có System Prompt.** Chỉ có thuộc tính UI/giọng đọc cho 3 nhân vật (`name`, `title`, `badgeText`, `headerRole`, `voicePitch`, `voiceTone`). | `app.js:10-74`. |
| **Cơ chế xử lý Context** | **Không có.** Đầu vào giọng nói (`userSpeech`) bị hàm `handleUserFinishedSpeaking()` bỏ qua hoàn toàn. | `app.js:764-765` truyền `userSpeech`; `app.js:819` khai báo không nhận tham số. |
| **Short-term & Long-term Memory** | **Không có.** Không có mảng `messages[]`, không lưu lịch sử hội thoại trong RAM, `localStorage` hay DB. | Toàn bộ `app.js` không có cấu trúc lưu turn hội thoại. |
| **Streaming Response** | **Không có.** Phản hồi là chuỗi nguyên câu lấy ngay tức thì sau `setTimeout(..., 1300)`. | `app.js:823-825, 834-835`. |
| **Function / Tool Calling** | **Không có.** | — |
| **Cá nhân hóa phản hồi** | **Chỉ ở mức chọn 1 trong 3 bộ 6 câu cố định** theo nhân vật (`star`, `female`, `male`) và chỉnh `pitch` / `rate` của `SpeechSynthesisUtterance`. | `app.js:831-846`. |
| **Error Handling & Fallback** | **Lỗi thiết kế nghiêm trọng:** Khi `SpeechRecognition` không hỗ trợ hoặc gặp bất kỳ lỗi nào (`onerror`, `not-allowed`), code vẫn chạy `simulateListeningFlow()` hoặc `handleUserFinishedSpeaking()` để phát câu trả lời giả lập như thể vừa nghe người dùng nói xong. | `app.js:768-770, 790-798, 810-817`. |
| **Giới hạn kỹ thuật hiện tại** | Không hiểu ngữ cảnh, không nhớ hội thoại, không có khả năng trò chuyện thực tế, không kiểm soát an toàn tâm lý, phụ thuộc Web Speech API (không hoạt động ổn định trên Firefox, một số iOS WebView hoặc khi không có mạng/mic). | `app.js:750-874`. |

---

## 7. Current Conversation Data Flow

Mô tả đầy đủ vòng đời một lượt tương tác hiện tại (xác minh từ `app.js:699-879`):

```mermaid
sequenceDiagram
    actor User as Người dùng
    participant UI as index.html (#micBtn / #speechBubble)
    participant SM as State Machine (app.js)
    participant STT as Web Speech Recognition
    participant Mock as CHARACTERS.responses[]
    participant TTS as window.speechSynthesis

    User->>UI: Nhấn nút Mic (#micBtn)
    UI->>SM: startInteraction() [currentState === 'idle']
    SM->>SM: initAudioContext() + startAmbientHum() (174Hz)
    SM->>UI: setState('listening') + playDreamChime('start')

    alt Trình duyệt hỗ trợ SpeechRecognition
        SM->>STT: recognition.start() [lang='vi-VN', continuous=false]
        alt Nhận dạng xong (onresult)
            STT-->>SM: userSpeech = event.results[0][0].transcript
            SM->>SM: handleUserFinishedSpeaking(userSpeech) [BỎ QUA userSpeech!]
        else Lỗi (onerror) hoặc kết thúc im lặng (onend)
            STT-->>SM: handleUserFinishedSpeaking()
        end
    else Không hỗ trợ SpeechRecognition hoặc exception
        SM->>SM: simulateListeningFlow() -> chờ cứng 3,800ms
        SM->>SM: handleUserFinishedSpeaking()
    end

    SM->>UI: setState('processing') ["Đang suy nghĩ..."]
    SM->>SM: setTimeout 1,300ms (giả lập độ trễ AI)
    SM->>Mock: respondAsLuckyDream() -> Math.random() chọn 1/6 câu
    Mock-->>SM: replyText
    SM->>UI: setState('speaking') + showSpeechBubble(replyText)

    alt window.speechSynthesis khả dụng
        SM->>TTS: synth.speak(utterance) [vi-VN, rate, pitch]
        TTS-->>SM: onend -> finishSpeaking()
    else Lỗi TTS hoặc không hỗ trợ
        SM->>SM: fallbackSpeakingDuration() [chờ 3,500ms - 7,000ms]
        SM->>SM: finishSpeaking()
    end

    SM->>SM: playDreamChime('end') + setTimeout 1,200ms
    SM->>UI: setState('idle') + hideSpeechBubble()
```

**Đánh giá vòng đời:** Người dùng phải bấm nút mic cho từng lượt (push-to-start), không có luồng AI thực sự, nội dung người dùng nói bị vứt bỏ ngay tại client, không có transcript của người dùng hiển thị trên UI, và không tự động quay lại lắng nghe sau khi AI nói xong.

---

## 8. Danh sách chức năng đã triển khai

| STT | Chức năng | Mức độ hoạt động | Bằng chứng |
|---:|---|---|---|
| 1 | **Giao diện Home Glassmorphism & Responsive** | Hoạt động ở mức giao diện tĩnh (`NOT VERIFIED` runtime trên Chrome thực) | `index.html:19-160`, `style.css:6-714, 2221-2389` |
| 2 | **Video Background Dual-Buffer Cross-Dissolve** | Triển khai đầy đủ cơ chế chuyển đổi giữa `bgVideoA` và `bgVideoB` dùng `requestVideoFrameCallback` + `requestAnimationFrame` | `index.html:31-59`, `app.js:240-457` |
| 3 | **Hệ thống 3 nhân vật & Theme động** (*Ngôi Sao*, *An Nhiên*, *Minh Triết*) | Chuyển CSS theme class (`theme-star`, `theme-female`, `theme-male`), đổi video nền, poster và lưu `localStorage` | `app.js:10-74, 497-543`, `style.css:971-1100` |
| 4 | **Onboarding chọn nhân vật lần đầu & Modal đổi nhân vật** | Tự mở khi chưa có `luckydream_selected_character`, hỗ trợ phím mũi tên/Enter/Space và thanh trượt `charActiveGlider` | `index.html:326-458`, `app.js:545-697` |
| 5 | **Settings Drawer & Quick Character Switcher** | Mở/đóng modal, chuyển nhanh 3 nhân vật, chỉnh slider tốc độ nói, chọn tông giọng, bật/tắt âm thanh nền & rung | `index.html:163-288`, `app.js:884-930` |
| 6 | **Web Audio Chime & Ambient Drone (174 Hz)** | Phát âm thanh chime khi mở/bắt đầu/kết thúc và sóng sin 174 Hz (nhưng có bug rò rỉ oscillator khi tắt/bật) | `app.js:144-225` |
| 7 | **UI State Machine cho Mic Button** | Hiển thị trực quan 4 trạng thái (`idle`, `listening`, `processing`, `speaking`) cùng pulse ring, audio bars và spinner | `app.js:702-748`, `style.css:420-698` |
| 8 | **Kiểm tra cú pháp JavaScript** | Đã chạy kiểm tra `node --check app.js` -> `EXIT:0` | Tool output `node --check app.js` |

---

## 9. Danh sách chức năng chưa hoàn thiện / Giả lập / Chưa triển khai

| STT | Chức năng | Phân loại | Bằng chứng |
|---:|---|---|---|
| 1 | **Trí tuệ nhân tạo / LLM Hội thoại tâm lý** | **Dữ liệu giả lập (Mock)** | `app.js:23-73, 828-835` (chọn ngẫu nhiên 1/6 câu tĩnh, bỏ qua `userSpeech`) |
| 2 | **Backend API, Auth, Session & Concurrency** | **Chưa triển khai** | Không có mã nguồn backend trong repository |
| 3 | **Database, Hồ sơ người dùng, Lịch sử chat, Memory** | **Chưa triển khai** | Chỉ có `localStorage` lưu ID nhân vật (`app.js:504`) |
| 4 | **Real-time Voice AI (WebRTC/WS, VAD, Barge-in, AEC)** | **Chưa triển khai** | Chỉ có `SpeechRecognition` đơn lượt & `speechSynthesis` (`app.js:750-860`) |
| 5 | **Live Transcript hai chiều (User & AI)** | **Chưa triển khai** | Chỉ có `#speechBubble` hiển thị text tạm của AI rồi ẩn khi về `idle` (`app.js:712, 738-748`) |
| 6 | **Hệ thống Thông báo (Notifications)** | **Dữ liệu giả lập (Mock)** | 2 thẻ thông báo cứng trong HTML (`index.html:304-321`), chấm unread biến mất tạm thời khi bấm và hiện lại khi F5 (`app.js:904`) |
| 7 | **Lưu cài đặt âm thanh & tốc độ giọng nói** | **Chưa hoàn thiện** | `toggleAmbientSound`, `voiceToneSelect`, `voiceSpeedRange`, `toggleHaptics` reset về mặc định mỗi lần tải lại trang |
| 8 | **Header Companion Pill (`pillCharTitle`)** | **Dead Code / Triển khai dở dang** | CSS (`style.css:1104-1217`) và JS (`app.js:122, 517-519`) xử lý phần tử `#pillCharTitle`, nhưng phần tử HTML này không tồn tại trong `index.html` |
| 9 | **Lời chào nhân vật (`speechGreeting`)** | **Dead Code** | Khai báo ở `app.js:20, 41, 62` nhưng không bao giờ được hiển thị hay đọc |
| 10 | **Cơ chế An toàn Tâm lý & Phát hiện Khủng hoảng** | **Chưa triển khai** | Không có classifier tự hại/tự tử, không có hotline, không có consent/disclaimer |
| 11 | **Build, Lint, Type Checking, Automated Tests** | **Chưa triển khai** | Không có `package.json`, test suite, ESLint, Stylelint hay CI/CD |

---

## 10. Các lỗi và rủi ro kỹ thuật

### P0 — Critical

1. **[P0-01] Hệ thống AI thực tế không tồn tại — Lời nói người dùng bị vứt bỏ hoàn toàn**
   - **Mô tả:** Chatbot không gửi nội dung người dùng đến bất kỳ mô hình AI nào; hàm xử lý nhận tham số rồi bỏ qua và trả lời ngẫu nhiên từ 6 câu có sẵn.
   - **Bằng chứng:** `app.js:764-765` gọi `handleUserFinishedSpeaking(userSpeech)`, nhưng `app.js:819` khai báo `function handleUserFinishedSpeaking()` không có tham số; `app.js:833-834` lấy `pool[Math.floor(Math.random() * pool.length)]`.
   - **Đường dẫn file:** `app.js` (dòng 23-73, 764-765, 819-835).
   - **Nguyên nhân:** Ứng dụng mới dừng ở mức prototype giao diện tĩnh, chưa có backend và LLM API.
   - **Mức độ ảnh hưởng:** Chức năng cốt lõi của chatbot tâm lý hoàn toàn không hoạt động; phản hồi vô nghĩa với ngữ cảnh người dùng.
   - **Giải pháp đề xuất:** Xây dựng Backend API kết nối LLM / Voice AI thực tế, truyền đầy đủ transcript/audio stream và lịch sử ngữ cảnh.

2. **[P0-02] Không có Backend, Database và cơ chế bảo mật API Key cho Voice AI**
   - **Mô tả:** Toàn bộ repo chỉ là tệp tĩnh client-side. Nếu tích hợp API AI/Voice trực tiếp vào `app.js` hiện tại sẽ làm lộ vĩnh viễn API Key cho bất kỳ ai mở DevTools.
   - **Bằng chứng:** Cấu trúc repo chỉ gồm 17 tệp frontend/asset (`index.html`, `app.js`, `style.css`, media).
   - **Đường dẫn file:** Toàn bộ repository `c:\Users\Admin\Downloads\APP_TAMLI`.
   - **Nguyên nhân:** Chưa xây dựng kiến trúc client-server.
   - **Mức độ ảnh hưởng:** Không thể tích hợp bất kỳ LLM hay Real-Time Voice API nào một cách an toàn và bảo mật.
   - **Giải pháp đề xuất:** Xây dựng Backend Service (Node.js/TypeScript hoặc Python/FastAPI) đảm nhiệm xác thực, cấp Ephemeral Token (cho Gemini Live / OpenAI Realtime / LiveKit), quản lý phiên, safety guardrails và kết nối Database.

3. **[P0-03] Thiếu hoàn toàn cơ chế An toàn Tâm lý, Khủng hoảng & Tuyên bố Pháp lý** *(Chi tiết tại Mục 12)*.

---

### P1 — High

4. **[P1-01] Race Condition do không quản lý Timer Handle trong State Machine giọng nói**
   - **Mô tả:** Nhiều `setTimeout` trong luồng `processing` -> `speaking` -> `idle` không được lưu ID để `clearTimeout`, và thiếu kiểm tra trạng thái hiện tại trước khi chuyển trạng thái.
   - **Bằng chứng:**
     - `app.js:823-825`: `setTimeout(() => respondAsLuckyDream(), 1300)` không có handle và không kiểm tra `if (currentState !== 'processing')`.
     - `app.js:864-866`: `fallbackSpeakingDuration` đặt `setTimeout(() => finishSpeaking(), duration)` (3.5s–7s) không thể bị hủy khi người dùng nhấn `#micBtn` để ngắt ở `app.js:804-807`.
     - `app.js:871-873`: `finishSpeaking()` đặt `setTimeout(() => setState('idle'), 1200)` không thể bị hủy nếu người dùng bắt đầu phiên mới trong vòng 1.2 giây đó.
   - **Đường dẫn file:** `app.js` (dòng 804-807, 819-826, 862-874).
   - **Nguyên nhân:** Thiếu `clearTimeout` tập trung trong `setState()` hoặc biến timer cho từng pha.
   - **Mức độ ảnh hưởng:** Khi ngắt lời hoặc chuyển trạng thái nhanh, UI có thể tự nhảy về `idle` đột ngột giữa lúc đang lắng nghe lượt mới, phát chime sai thời điểm.
   - **Giải pháp đề xuất:** Quản lý tập trung mọi timer (`processingTimer`, `fallbackSpeechTimer`, `finishDelayTimer`), hủy toàn bộ timer cũ mỗi khi chuyển state hoặc kết thúc phiên, và thêm guard kiểm tra state/sessionId.

5. **[P1-02] Rò rỉ Web Audio API `OscillatorNode` khi bật/tắt âm thanh nền**
   - **Mô tả:** Mỗi lần `startAmbientHum()` chạy sẽ tạo mới một `OscillatorNode` ở 174 Hz và kết nối vào `audioCtx.destination`, nhưng `stopAmbientHum()` chỉ giảm `gain` xuống `0.0001` mà không bao giờ gọi `osc.stop()` hay `osc.disconnect()`.
   - **Bằng chứng:** `app.js:195-225` (biến `osc` là biến cục bộ trong `startAmbientHum`, không được lưu ra ngoài để `stopAmbientHum` dọn dẹp).
   - **Đường dẫn file:** `app.js` (dòng 195-225).
   - **Nguyên nhân:** Không lưu tham chiếu `ambientOsc` để dừng node âm thanh.
   - **Mức độ ảnh hưởng:** Rò rỉ tài nguyên Web Audio trên thiết bị di động khi người dùng bật/tắt nhiều lần; các node chạy ngầm vĩnh viễn cho đến khi đóng tab.
   - **Giải pháp đề xuất:** Lưu `ambientOsc`, gọi `ambientOsc.stop()` và `ambientOsc.disconnect()` sau khi ramp gain về `0`, đồng thời hủy timer nếu bật lại trước khi ramp xong.

6. **[P1-03] Lỗi `SpeechRecognition` (kể cả từ chối quyền Micro) bị bỏ qua và vẫn giả lập AI trả lời**
   - **Mô tả:** Khi người dùng từ chối cấp quyền micro (`not-allowed`), mất mạng (`network`), hoặc không nói gì (`no-speech`), `recognition.onerror` vẫn gọi thẳng `handleUserFinishedSpeaking()` và khiến AI "trả lời" như bình thường.
   - **Bằng chứng:** `app.js:768-770` (`recognition.onerror = () => { handleUserFinishedSpeaking(); };`), và `app.js:793-795` fallback sang `simulateListeningFlow()`.
   - **Đường dẫn file:** `app.js` (dòng 768-770, 790-798).
   - **Nguyên nhân:** Handler `onerror` không kiểm tra `event.error` và không báo lỗi quyền micro cho người dùng.
   - **Mức độ ảnh hưởng:** Gây nhầm lẫn nghiêm trọng (người dùng chưa cấp quyền mic hoặc chưa nói gì nhưng bot vẫn tự phản hồi); không đạt chuẩn quản lý trạng thái micro của Voice AI.
   - **Giải pháp đề xuất:** Phân loại `event.error` (`not-allowed`, `audio-capture`, `network`, `no-speech`), hiển thị thông báo hướng dẫn cấp quyền mic rõ ràng và đưa về `idle`.

7. **[P1-04] Không thể hủy trạng thái `processing` & không lưu cài đặt người dùng**
   - **Mô tả:** Khi ở trạng thái `processing`, nhấn `#micBtn` không làm gì cả (`startInteraction` chỉ xử lý `idle`, `listening`, `speaking`). Ngoài ra các cài đặt giọng nói, tốc độ, âm thanh nền, rung không được lưu vào `localStorage`.
   - **Bằng chứng:** `app.js:787-808` (thiếu nhánh `else if (currentState === 'processing')`); `app.js:920-954` (chỉ đọc/ghi `luckydream_selected_character`).
   - **Đường dẫn file:** `app.js` (dòng 787-808, 920-954).
   - **Nguyên nhân:** Chưa triển khai đầy đủ action hủy tác vụ và persistence cho settings.
   - **Mức độ ảnh hưởng:** Trải nghiệm người dùng bị kẹt nếu network/AI phản hồi chậm; mất cài đặt mỗi lần tải lại trang.
   - **Giải pháp đề xuất:** Hỗ trợ AbortController để hủy yêu cầu đang xử lý và lưu toàn bộ user preferences vào DB/localStorage.

---

### P2 — Medium

8. **[P2-01] Payload Video nền quá nặng (`bg.mp4` = 13.66 MB) và tải trước 2 video cùng lúc**
   - **Mô tả:** Cả `#bgVideoA` và `#bgVideoB` đều trỏ `src="bg.mp4"` với `preload="auto"`, tải ngay khi khởi chạy. Tổng 3 video lên tới ~20.5 MB.
   - **Bằng chứng:** `index.html:32-55`; kích thước file thực tế: `bg.mp4` = 13,660,594 bytes, `bg1.mp4` = 3,358,665 bytes, `bg2.mp4` = 3,500,147 bytes.
   - **Đường dẫn file:** `index.html` (dòng 32-55), `bg.mp4`, `bg1.mp4`, `bg2.mp4`.
   - **Nguyên nhân:** Video MP4 chưa được nén/tối ưu bit-rate cho web/mobile và gán `preload="auto"` cho cả buffer standby.
   - **Mức độ ảnh hưởng:** Tải chậm trên mạng 4G di động, tiêu tốn băng thông và RAM giải mã video cạnh tranh CPU/GPU với luồng WebRTC/AudioWorklet trong tương lai.
   - **Giải pháp đề xuất:** Nén `bg.mp4` xuống ~2–4 MB (H.264/WebM), dùng adaptive resolution hoặc chỉ `preload="metadata"` cho standby nếu không cần pre-buffer ngay, hoặc cân nhắc 1 `<video>` + CSS loop/MSE nếu mục tiêu tiết kiệm bộ nhớ trên mobile.

9. **[P2-02] Vòng lặp `requestAnimationFrame(monitorLoop)` chạy liên tục dư thừa**
   - **Mô tả:** Dù trình duyệt có hỗ trợ `requestVideoFrameCallback` (`attachFrameMonitor` tại `app.js:351-363`), hệ thống vẫn khởi chạy `requestAnimationFrame(monitorLoop)` (`app.js:365-370, 392`) chạy 60–120 lần/giây liên tục kể cả khi tab ở nền (`document.hidden`).
   - **Bằng chứng:** `app.js:365-392`.
   - **Đường dẫn file:** `app.js` (dòng 351-392).
   - **Nguyên nhân:** Không tách nhánh fallback giữa `requestVideoFrameCallback` và `requestAnimationFrame`.
   - **Mức độ ảnh hưởng:** Lãng phí CPU/pin trên thiết bị di động, có thể ảnh hưởng hiệu năng audio thread.
   - **Giải pháp đề xuất:** Chỉ chạy `monitorLoop` làm fallback khi `'requestVideoFrameCallback' in HTMLVideoElement.prototype` là `false`, và tạm dừng khi `document.hidden === true`.

10. **[P2-03] Lỗi Accessibility (a11y): Chặn phóng to, ẩn transcript khỏi Screen Reader, thiếu thao tác bàn phím**
    - **Mô tả:**
      - `index.html:5` đặt `maximum-scale=1.0, user-scalable=no` vi phạm WCAG 2.1 (chặn zoom trên di động).
      - `index.html:99` đặt `aria-hidden="true"` trên `.character-focus-zone`, vô tình ẩn luôn `#speechBubble` và `#speechText` khỏi công nghệ hỗ trợ (Screen Reader).
      - `index.html:67` gắn `role="button" tabindex="0"` cho `#headerLogoBox` nhưng `app.js:693-697` chỉ lắng nghe `click`, không lắng nghe `Enter`/`Space`.
    - **Đường dẫn file:** `index.html` (dòng 5, 67, 99), `app.js` (dòng 693-697).
    - **Nguyên nhân:** Thiếu kiểm tra chuẩn WCAG/ARIA.
    - **Mức độ ảnh hưởng:** Người dùng khiếm thị hoặc dùng bàn phím không tiếp cận được phụ đề AI và nút đổi nhân vật qua logo.
    - **Giải pháp đề xuất:** Bỏ `user-scalable=no` và `maximum-scale=1.0`; chuyển `aria-hidden="true"` ra khỏi `#speechBubble` và thêm `aria-live="polite"` cho vùng transcript; dùng thẻ `<button>` chuẩn cho `#headerLogoBox`.

11. **[P2-04] Dead Code & Tài nguyên dư thừa trong Repository**
    - **Mô tả:**
      - `#pillCharTitle` và `.header-companion-pill` được CSS/JS tham chiếu (`app.js:122, 517-519`, `style.css:1104-1217, 2346-2361`) nhưng không tồn tại trong `index.html`.
      - `activeChar.voiceRate` (`app.js:841`) luôn `undefined` vì các object chỉ có `voicePitch` và `voiceTone`.
      - `CHARACTERS[*].speechGreeting` (`app.js:20, 41, 62`) không được sử dụng.
      - 3 tệp ảnh `img123.png` (1.94 MB), `screenshot_desktop.png` (981 KB), `screenshot_mobile.png` (426 KB) nằm trong repo nhưng không được tham chiếu ở đâu.
    - **Đường dẫn file:** `app.js` (dòng 20, 41, 62, 122, 517-519, 841), `style.css` (dòng 1104-1217, 2346-2361), thư mục gốc.
    - **Nguyên nhân:** Tàn dư từ các lần chỉnh sửa giao diện trước nhưng chưa dọn dẹp.
    - **Mức độ ảnh hưởng:** Tăng kích thước repo (~3.35 MB ảnh thừa + ~120 dòng CSS thừa), gây nhầm lẫn khi bảo trì.
    - **Giải pháp đề xuất:** Dọn dẹp dead code và đưa các ảnh tham khảo ra khỏi thư mục deploy production.

12. **[P2-05] Thiếu kiểm tra khóa ngữ cảnh `voiceToneSelect` khi đổi nhân vật**
    - **Mô tả:** `applyCharacter()` ép `voiceToneSelect.value = char.voiceTone` (`app.js:540-542`), ghi đè tùy chọn giọng của người dùng mỗi lần đổi nhân vật.
    - **Đường dẫn file:** `app.js` (dòng 540-542).
    - **Mức độ ảnh hưởng:** Mất tùy chỉnh của người dùng; khi sang Voice AI cần tách biệt rõ "Persona Voice ID" và "Tone/Speed Preferences".

---

### P3 — Low

13. **[P3-01] Tỷ lệ lặp lại câu trả lời cao & nhãn tốc độ không khớp giá trị**
    - **Mô tả:** `Math.floor(Math.random() * 6)` (`app.js:833`) có xác suất 16.7% lặp lại đúng câu vừa nói. Nhãn tốc độ luôn ghi `"Thư thả (${e.target.value}x)"` (`app.js:921`) ngay cả khi chọn `1.2x`.
    - **Đường dẫn file:** `app.js` (dòng 833-834, 920-922).
    - **Giải pháp đề xuất:** Khi thay thế bằng LLM thực sẽ tự hết lặp; cập nhật nhãn động theo khoảng tốc độ (*Chậm rãi*, *Thư thả*, *Tự nhiên*, *Nhanh*).

14. **[P3-02] Không thể kiểm chứng hành vi Runtime trên Chrome trong môi trường Audit (`NOT VERIFIED`)**
    - **Mô tả:** Thử nghiệm tự động qua `browser` subagent báo lỗi `Could not find DevToolsActivePort for chrome at C:\Users\Admin\AppData\Local\Google\Chrome\User Data\DevToolsActivePort (ENOENT)`.
    - **Mức độ ảnh hưởng:** Các lỗi console runtime, hiệu năng cross-dissolve video thực tế trên GPU, hành vi `SpeechRecognition` thực tế, và layout trên thiết bị di động thật chưa được xác nhận bằng công cụ tự động.
    - **Giải pháp đề xuất:** Bật Chrome remote debugging (`chrome://inspect/#remote-debugging`) hoặc bổ sung bộ test Playwright (desktop + mobile emulation) trong quá trình kiểm thử giai đoạn kế tiếp.

---

## 11. Security & Privacy Audit

| Hạng mục bảo mật & Quyền riêng tư | Trạng thái hiện tại | Mức độ rủi ro | Bằng chứng & Nhận định |
|---|---|---|---|
| **Quản lý API Keys / Secrets** | Không có key trong repo | **Hiện tại: Thấp / Tương lai: P0 nếu sai kiến trúc** | Chưa gọi API nào nên chưa lộ key. **Rủi ro lớn nhất khi triển khai Voice AI** là tuyệt đối không đặt Gemini/OpenAI/LiveKit API key trong `app.js`; bắt buộc cấp **Ephemeral Token** ngắn hạn (60s–120s) từ Backend. |
| **Authentication & Authorization** | **Không có** | **P0** | Chưa có đăng nhập, chưa có JWT/session cookie, chưa phân tách dữ liệu theo `user_id`. Bất kỳ ai mở URL đều dùng trực tiếp trên trình duyệt. |
| **XSS (Cross-Site Scripting)** | An toàn cơ bản ở hiện tại | **P3** | `app.js:464, 739` dùng `textContent` thay vì `innerHTML`, giúp tránh DOM XSS khi hiển thị transcript. Cần tiếp tục duy trì nguyên tắc này khi render live transcript từ LLM/STT. |
| **Transport Security (HTTPS/WSS) & Mic Permissions** | Chưa cấu hình | **P1** | `navigator.mediaDevices.getUserMedia` và WebRTC yêu cầu **Secure Context (HTTPS)** trên mọi domain ngoài `localhost`. Chưa có header HSTS hay kiểm tra `window.isSecureContext`. |
| **Content Security Policy (CSP) & SRI** | **Không có** | **P2** | `index.html` không có `<meta http-equiv="Content-Security-Policy">` và link Google Fonts (`index.html:13-15`) không có giới hạn CSP `connect-src` / `media-src` / `script-src`. |
| **Quyền riêng tư & Thu âm Micro (Consent)** | **Không có** | **P0** | Chưa có màn hình/hộp thoại xin phép & giải thích rõ việc thu âm giọng nói, truyền dữ liệu lên AI provider, thời gian lưu trữ audio/transcript trước khi gọi mic. |
| **Lưu trữ, Truy cập & Xóa dữ liệu cá nhân (GDPR / Nghị định 13/2023/NĐ-CP VN)** | **Không có** | **P0** | Chưa có chính sách bảo mật (Privacy Policy), chưa có cơ chế "Xóa toàn bộ lịch sử trò chuyện" / "Xóa tài khoản" / "Không lưu transcript" (Incognito/Ephemeral mode) — đặc biệt nhạy cảm với dữ liệu sức khỏe tâm thần. |
| **Prompt Injection & Truy cập dữ liệu trái phép** | **Chưa có** | **P1** | Khi tích hợp Voice AI có Tool Calling & Memory DB: người dùng có thể nói câu lệnh đánh lừa AI (audio/text prompt injection) để đọc system prompt hoặc gọi tool trái phép. Cần tách biệt system instruction server-side, xác thực mọi tool parameter bằng `user_id` từ JWT trên backend, và không bao giờ tin cậy dữ liệu từ client. |

---

## 12. Psychological Safety Audit

Ứng dụng hỗ trợ sức khỏe tinh thần có yêu cầu an toàn cao hơn hẳn chatbot thông thường, đặc biệt khi chuyển sang **giọng nói hai chiều thời gian thực** (nơi AI trả lời ngay lập tức bằng giọng nói trước khi qua mắt kiểm duyệt thủ công).

| Tiêu chí an toàn tâm lý | Hiện trạng | Mức độ | Phân tích & Bằng chứng |
|---|---|---|---|
| **Phản hồi đồng cảm, không phán xét** | Đạt ở mức văn bản mẫu tĩnh | P3 | Các câu mẫu (`app.js:23-73`) mang âm sắc nhẹ nhàng, không phán xét. Tuy nhiên vì bỏ qua `userSpeech`, sự "đồng cảm" là giả tạo — có thể phản tác dụng nếu người dùng vừa kể chuyện đau buồn nhưng AI trả lời câu ngẫu nhiên lạc đề (ví dụ: `"Chúc bạn ngủ ngon"` hoặc `"Ngôi Sao yêu quý bạn"`). |
| **Nhận biết tín hiệu khủng hoảng & tự hại/tự tử** | **Chưa triển khai** | **P0** | Không có bộ phân loại rủi ro (crisis detector), không có từ khóa/ngữ nghĩa tiếng Việt cảnh báo tự tử, tự làm hại, bạo lực gia đình hay khủng hoảng cấp tính. |
| **Hướng dẫn tìm kiếm hỗ trợ khẩn cấp & chuyên gia** | **Chưa triển khai** | **P0** | Không hiển thị số điện thoại khẩn cấp (tại Việt Nam: `115` Cấp cứu Y tế, `113` Công an, `111` Tổng đài Quốc gia Bảo vệ Trẻ em, hoặc danh bạ đường dây hỗ trợ tâm lý/bệnh viện chuyên khoa tâm thần uy tín) và nút gọi nhanh khi phát hiện khủng hoảng. |
| **Không tự ý chẩn đoán & không tự nhận là chuyên gia** | **Vi phạm (Cảnh báo nghiêm trọng)** | **P0** | `index.html:348` ghi `"Không gian trị liệu & Lắng nghe cảm xúc"` và `index.html:454` ghi **`"Được chứng nhận bởi không gian tâm lý LuckyDream"`** — đây là tuyên bố tự chứng nhận gây hiểu lầm như dịch vụ trị liệu/lâm sàng được cấp phép, trong khi không có bất kỳ disclaimer nào nêu rõ AI chỉ mang tính lắng nghe đồng hành, không thay thế bác sĩ/chuyên gia tâm lý. |
| **Không kết luận cảm xúc thiếu căn cứ chỉ từ giọng nói** | Chưa áp dụng (chưa có phân tích âm thanh) | P1 (Khi lên Voice) | Khi tích hợp mô hình Speech-to-Speech (Gemini Live / OpenAI Realtime), mô hình nghe được âm sắc/nhịp thở/giọng run. Cần ràng buộc trong System Prompt: **không tự ý suy đoán bệnh lý hay khẳng định chắc chắn trạng thái tâm thần của người dùng chỉ từ âm thanh giọng nói** (chỉ phản chiếu nhẹ nhàng bằng câu hỏi mở như *"Nghe giọng bạn hôm nay có vẻ hơi mệt, bạn có muốn chia sẻ thêm không?"*). |
| **Không tạo sự phụ thuộc cảm xúc vào AI** | **Có dấu hiệu vi phạm trong câu mẫu** | **P1** | `app.js:29`: `"Mình yêu quý bạn rất nhiều!"`; `app.js:48`: `"Đêm nay có An Nhiên ở đây lắng nghe bạn rồi, bạn sẽ không còn cảm thấy cô đơn nữa đâu."` — Những câu này dễ tạo gắn bó/lệ thuộc cảm xúc không lành mạnh. Cần sửa prompt theo hướng khuyến khích kết nối với người thân, bạn bè ngoài đời thực và ranh giới AI rõ ràng. |
| **Minh bạch trạng thái Micro, dừng thu âm ngay lập tức & bảo vệ audio** | **Chưa đạt chuẩn** | **P0** | Chưa có nút **Tắt mic / Kết thúc cuộc gọi** nổi bật cố định; chưa có xác nhận thu hồi `MediaStreamTrack.stop()`; chưa có cơ chế tắt lưu trữ audio thô (opt-in/no raw audio retention by default). |

### Đặc thù thách thức an toàn trong Real-Time Voice AI
Trong hội thoại giọng nói thời gian thực, AI phát âm thanh **streaming từng chunk** ngay khi vừa sinh token đầu tiên (latency ~300–500ms). Điều này tạo ra rủi ro: **AI có thể nói ra câu không an toàn trước khi bộ kiểm duyệt hậu kiểm (post-check) kịp chặn.** Do đó bắt buộc phải có kiến trúc phòng thủ đa lớp:
1. **Input Guardrail song song (Real-time Transcript Monitor):** Chạy bộ phân loại khủng hoảng (Keyword + Fast Classifier LLM) ngay trên từng đoạn transcript người dùng vừa nói -> Nếu phát hiện ý định tự hại/khủng hoảng: **ngắt phiên AI thông thường ngay lập tức**, kích hoạt kịch bản phản hồi an toàn cố định (deterministic crisis script) + hiện thẻ thông tin đường dây nóng khẩn cấp trên màn hình.
2. **System Prompt Guardrail chặt chẽ** (không chẩn đoán, không kê đơn, không khuyến khích cô lập xã hội, luôn giữ ranh giới AI).
3. **Output Guardrail / Safety Tool:** Nếu sử dụng mô hình Speech-to-Speech trực tiếp, bật bộ lọc an toàn mức cao nhất của nhà cung cấp và cung cấp công cụ `escalate_crisis_support` buộc model gọi ngay khi phát hiện dấu hiệu nguy hiểm để UI hiển thị thẻ hỗ trợ khẩn cấp. (Hoặc dùng pipeline STT -> Guarded LLM -> TTS nếu sản phẩm yêu cầu kiểm duyệt 100% văn bản trước khi phát âm thanh).

---

## 13. Voice AI Readiness Assessment

Đánh giá dựa trên **19 yêu cầu bắt buộc** của hệ thống Real-Time AI Voice Agent trong đề bài:

| STT | Yêu cầu mục tiêu | Trạng thái hiện tại | Bằng chứng cụ thể | Mức sẵn sàng |
|---:|---|---|---|---|
| 1 | **Full-duplex / hội thoại 2 chiều độ trễ thấp** | ❌ Chưa có | Turn-based: nhấn nút -> nói -> chờ 1.3s -> TTS -> chờ 1.2s -> về idle (`app.js:783-874`) | 0% |
| 2 | **Real-time audio streaming** | ❌ Chưa có | Không có `getUserMedia`, `AudioWorklet`, WebRTC hay WebSocket audio | 0% |
| 3 | **Continuous listening trong phiên bật sẵn** | ❌ Chưa có | `recognition.continuous = false` (`app.js:756`), tự tắt sau 1 câu | 0% |
| 4 | **Voice Activity Detection (VAD)** | ❌ Chưa có | Không có Silero VAD, WebRTC VAD hay server VAD; giả lập timeout `3800ms` (`app.js:816`) | 0% |
| 5 | **Automatic turn detection** | ❌ Chưa có | Phụ thuộc `onend` của Web Speech API hoặc bấm nút thủ công | 5% |
| 6 | **Tự động nhận biết người dùng nói xong** | ⚠️ Rất hạn chế | Chỉ nhận từ `SpeechRecognition.onresult` (cắt cứng khi ngắt hơi, không hiểu ngữ nghĩa) | 10% |
| 7 | **Tự động chuyển lượt không cần bấm gửi** | ❌ Chưa có | Phải bấm `#micBtn` lại cho mỗi lượt hội thoại (`app.js:787`) | 0% |
| 8 | **AI phản hồi trực tiếp bằng giọng nói** | ⚠️ Thô sơ | Dùng `window.speechSynthesis` với giọng OS mặc định, không tự nhiên | 20% |
| 9 | **Barge-in (ngắt lời bằng giọng nói khi AI đang nói)** | ❌ Chưa có | Khi `speaking`, mic không hề nghe; chỉ ngắt được bằng cách bấm nút `#micBtn` (`app.js:804-807`) | 0% |
| 10 | **Hủy audio response ngay khi bị ngắt lời** | ⚠️ Một phần | Bấm `#micBtn` gọi `synth.cancel()`, nhưng lỗi không hủy timer `fallbackSpeakingDuration` (`app.js:864`) | 20% |
| 11 | **Tự động tiếp tục lắng nghe sau khi AI phản hồi** | ❌ Chưa có | `finishSpeaking()` luôn đưa về `'idle'` (`app.js:872`) | 0% |
| 12 | **Context awareness xuyên suốt phiên** | ❌ Chưa có | Không có LLM, không lưu lịch sử turn, vứt bỏ `userSpeech` | 0% |
| 13 | **Live transcript cho cả User và AI** | ⚠️ Rất hạn chế | Chỉ có `#speechBubble` hiện câu AI 1 lần, không streaming, không có transcript user | 15% |
| 14 | **Noise suppression (Khử ồn)** | ❌ Chưa có | Không dùng `getUserMedia({ audio: { noiseSuppression: true } })` | 0% |
| 15 | **Acoustic echo cancellation (Khử tiếng vọng)** | ❌ Chưa có | Không dùng `getUserMedia({ audio: { echoCancellation: true } })` hay WebRTC AEC | 0% |
| 16 | **Quản lý trạng thái microphone** | ⚠️ Rất hạn chế | Có UI 4 trạng thái (`idle`/`listening`/`processing`/`speaking`), nhưng thiếu trạng thái `muted`, `permission-denied`, `reconnecting` | 25% |
| 17 | **Reconnection & xử lý gián đoạn mạng** | ❌ Chưa có | Không có kết nối mạng liên tục nào để reconnect | 0% |
| 18 | **Kết thúc phiên & giải phóng toàn bộ tài nguyên audio** | ❌ Chưa đạt | Chưa giải phóng `MediaStreamTrack`, thậm chí `stopAmbientHum()` còn làm rò rỉ `OscillatorNode` (`app.js:218-225`) | 5% |
| 19 | **Hỗ trợ tiếng Việt tự nhiên** | ⚠️ Rất hạn chế | Đặt `lang = 'vi-VN'`, nhưng chất lượng phụ thuộc hoàn toàn Web Speech API / OS TTS (rất thiếu tự nhiên hoặc lỗi trên nhiều thiết bị) | 15% |

**Tổng kết Voice AI Readiness:** Hệ thống hiện tại chỉ đáp ứng khoảng **~6%–12%** (chủ yếu ở lớp UI trạng thái nút mic và CSS animation), **chưa đáp ứng bất kỳ yêu cầu kỹ thuật cốt lõi nào** của một Real-Time Full-Duplex Voice Agent.

---

## 14. Gap Analysis

| Lĩnh vực | Hiện trạng (As-Is) | Mục tiêu (To-Be) | Khoảng cách (Gap) & Hành động bắt buộc |
|---|---|---|---|
| **Audio Transport & Media** | Web Speech API cục bộ | Full-duplex WebRTC (Opus, AEC/NS/AGC) hoặc WS AudioWorklet | Bỏ `SpeechRecognition` & `speechSynthesis`; tích hợp WebRTC Client SDK + Audio Capture/Playback pipeline + iOS Safari `AudioContext`/`audioSession` unlock. |
| **Voice AI Brain** | 18 câu cứng `Math.random()` | Speech-to-Speech Realtime Model / Low-latency Voice Pipeline hỗ trợ tiếng Việt tự nhiên, ngữ điệu đồng cảm | Tích hợp LiveKit Agents + Gemini Live API (hoặc OpenAI Realtime / Pipeline STT-LLM-TTS), tinh chỉnh System Prompt cho 3 nhân vật (*Ngôi Sao*, *An Nhiên*, *Minh Triết*). |
| **Turn-taking & Barge-in** | Bấm nút từng lượt | VAD + Semantic Turn Detection + Adaptive Barge-in (phân biệt backchannel *"ừm"*, *"dạ"* với ngắt lời thật) | Cấu hình VAD + Turn Detector + Auto-cancel TTS/Audio track ngay khi user ngắt lời, kèm AEC warm-up guard 2–3s đầu phiên. |
| **Backend & Security** | Không có server | API Server + Signaling/Token Service + Rate Limit + Auth | Xây dựng Backend API (Node/TypeScript hoặc Python/FastAPI) cấp Ephemeral Token, xác thực người dùng, ẩn toàn bộ API keys. |
| **Database & Memory** | 1 key `localStorage` | PostgreSQL (+ `pgvector` cho long-term memory) + Redis (active session state) | Thiết kế schema: `users`, `consents`, `voice_sessions`, `transcript_turns`, `user_memories`, `safety_events`; hỗ trợ xóa dữ liệu theo yêu cầu. |
| **Psychological Safety** | Chưa có, có claim gây hiểu lầm | Multi-layer Crisis Guardrail, Hotline VN (`111`/`113`/`115`), Disclaimer rõ ràng | Sửa copywriting vi phạm (`index.html:454`), thêm Consent & Disclaimer trước phiên, triển khai Crisis Detector real-time + UI thẻ hỗ trợ khẩn cấp. |
| **Live Transcript & UI Call** | 1 bubble tạm của AI | Call Controls (Start/End Call, Mute/Unmute, Pause), Live Transcript scroll hai chiều User & AI, Reconnect indicator | Mở rộng UI giữ nguyên thẩm mỹ glassmorphism nhưng bổ sung chế độ "Cuộc gọi thoại" rõ ràng, nút Mute/End Call luôn truy cập được. |

---

## 15. So sánh các công nghệ Voice AI

Đối chiếu dựa trên tài liệu kỹ thuật chính thức cập nhật (`ai.google.dev`, `platform.openai.com`, `docs.livekit.io` và benchmark pipeline STT→LLM→TTS):

| Tiêu chí | **1. Gemini Live API (Direct WS)** | **2. OpenAI Realtime API (WebRTC)** | **3. LiveKit Agents + Realtime/Pipeline** | **4. Custom WebRTC (tự dựng)** | **5. Custom WebSocket Streaming** | **6. STT → LLM → TTS Pipeline (thuần)** |
|---|---|---|---|---|---|---|
| **Tài liệu / Giao thức chuẩn** | `BidiGenerateContent` / `BidiGenerateContentConstrained` (WebSocket + Ephemeral Token `v1beta/auth_tokens`) | WebRTC (`POST /v1/realtime/sessions` lấy Ephemeral Key) + Data Channel | LiveKit WebRTC SFU + Python/Node `AgentSession` kết nối Gemini Live / OpenAI / STT-LLM-TTS | Tự dựng `RTCPeerConnection` + TURN/STUN + Media Server (`aiortc`/`pion`) | Browser `AudioWorklet` PCM -> Backend WS -> AI Model WS | Deepgram Nova-3 / Azure STT -> LLM -> ElevenLabs Flash v2.5 / Azure / Cartesia |
| **Độ trễ hội thoại** | Rất thấp (~300–500ms) | Rất thấp (~300–500ms) | Rất thấp (~350–600ms với Realtime; ~550–900ms với Pipeline) | Rất thấp nhưng khó tối ưu jitter buffer | Trung bình-Thấp (~400–700ms; dễ nghẽn TCP head-of-line trên 4G) | Trung bình (~500–900ms+ TTFA tùy region routing đến VN) |
| **Mức độ tự nhiên giọng nói** | Rất cao (native speech-to-speech, biểu cảm tự nhiên) | Rất cao (native speech-to-speech, giàu sắc thái) | Phụ thuộc model lõi (rất cao nếu dùng Gemini Live/OpenAI/ElevenLabs) | Phụ thuộc model lõi | Phụ thuộc model lõi | Cao với ElevenLabs v4/Flash v2.5; ổn định, chuẩn phát âm với Azure Neural |
| **Hỗ trợ tiếng Việt** | Hỗ trợ tiếng Việt (`ai.google.dev`), nhưng cần prompt kỹ để giữ dấu thanh/từ xưng hô đồng nhất | Hỗ trợ tiếng Việt tốt; đôi lúc có accent hơi Tây ở một số giọng cố định | Kế thừa từ model + hỗ trợ Multilingual Turn Detector & Azure/ElevenLabs tiếng Việt | Phụ thuộc model lõi | Phụ thuộc model lõi | Tốt nhất về kiểm soát dấu thanh, từ ngữ chuyên biệt & giọng vùng miền (Azure `vi-VN-HoaiMyNeural` / `NamMinhNeural`, ElevenLabs) |
| **Barge-in (Ngắt lời)** | Có sẵn (`START_OF_ACTIVITY_INTERRUPTS`); client phải tự xóa playback buffer khi nhận tín hiệu ngắt | Có sẵn qua WebRTC media track + server cancel | **Xuất sắc:** Adaptive Interruption Handling phân biệt được *"ừm/à"* (backchannel) với ngắt lời thật + tự ngắt track WebRTC | Phải tự lập trình toàn bộ | Phải tự quản lý flush PCM buffer phía client | Cần tự đồng bộ hủy STT/LLM/TTS queue (rất dễ bug nếu không dùng framework như LiveKit/Pipecat) |
| **VAD & Turn Detection** | VAD tích hợp server-side + hỗ trợ ActivityStart/End tùy chỉnh | `server_vad` (im lặng) & **`semantic_vad`** (hiểu ngữ nghĩa câu nói chưa xong) | Silero VAD + **Multimodal/Semantic Turn Detector** + hỗ trợ `realtime_llm` | Tự tích hợp Silero/WebRTC VAD | Tự tích hợp hoặc dựa vào AI server | Endpointing theo silence (dễ cắt lời khi người dùng ngập ngừng khóc/nghĩ) trừ khi có semantic EOU |
| **Chi phí ước tính** | **Thấp nhất** trong nhóm S2S (~$3/1M audio in, ~$12/1M audio out; ~$0.005–$0.018/phút, tăng theo context nếu không nén) | **Rất cao** (`gpt-realtime-2.1`: $32 in / $64 out per 1M; `mini`: $10 in / $20 out per 1M) | LiveKit Cloud: Free 1,000 phút/tháng (5 concurrent), Ship $50/tháng (5,000 phút), overage $0.01/phút + phí model (hoặc self-host SFU miễn phí) | Cao (chi phí hạ tầng TURN/Media server + kỹ sư vận hành) | Trung bình (chi phí proxy server + model) | Trung bình-Cao (cộng dồn 3 hóa đơn: STT + LLM + TTS; ElevenLabs khá đắt nếu chat dài) |
| **Khả năng mở rộng** | Cao (managed by Google), nhưng giới hạn 10 phút/WS & ~15 phút audio session (cần Compression + Resumption) | Cao (60 phút/session), bị giới hạn rate limit & chi phí cao khi scale | **Rất cao:** SFU phân tán, hỗ trợ từ 5 đến 600+ concurrent sessions hoặc self-host Kubernetes | Khó mở rộng (tự quản lý TURN & SFU scaling) | Trung bình (stateful WebSocket scaling) | Cao nhưng tốn nhiều kết nối đồng thời tới 3 vendor |
| **Tính ổn định & Mobile Browser (iOS Safari / Android)** | Trung bình-Khá trên WS; cần tự xử lý `AudioWorklet`, mất mạng 4G và iOS `AudioContext` | **Cao:** WebRTC tự thích nghi mất gói UDP/Opus & dùng native AEC | **Cao nhất:** WebRTC SDK xử lý sẵn iOS Safari audio unlock, AEC, ICE reconnect, adaptive bitrate | Trung bình (dễ lỗi ICE/Safari nếu tự làm) | Kém hơn WebRTC trên mạng di động không ổn định | Phụ thuộc lớp transport (tốt nếu chạy qua LiveKit WebRTC, kém nếu qua WS thuần) |
| **Bảo mật & Safety Guardrail** | Tốt với Ephemeral Token; tuy nhiên client nối thẳng Google nên **khó chèn guardrail server-side inline** | Tốt với Ephemeral Key; **khó chặn âm thanh trước khi phát nếu nối thẳng client->OpenAI** | **Tốt nhất:** Server Agent nằm giữa phòng WebRTC, giữ toàn bộ key/DB/memory & chạy Safety Guardrail server-side | Tốt nhưng tốn công bảo mật | Tốt vì đi qua server trung gian | **Tuyệt đối cho kiểm duyệt text** (kiểm tra 100% văn bản LLM trước khi đưa qua TTS) |
| **Độ phức tạp triển khai** | Trung bình (phải viết AudioWorklet resample 16kHz/24kHz & Session Resumption) | Thấp-Trung bình (nhưng vẫn cần backend cho auth, memory & safety) | Trung bình (dùng SDK chuẩn Python/Node, không phải tự viết WebRTC/Worklet/VAD/resampling) | **Rất cao** (không khuyến nghị) | Trung bình-Cao | Cao (phải ghép nối & tối ưu 3 dịch vụ) |

---

## 16. Kiến trúc Voice Agent được đề xuất

Đối với một **Ứng dụng Tâm Lý Tiếng Việt trên trình duyệt (Desktop + Mobile Safari/Android)** yêu cầu độ trễ thấp, hỗ trợ ngắt lời tự nhiên, **nhưng bắt buộc phải kiểm soát an toàn tâm lý, lưu memory an toàn và không lộ logic/API key**, phương án tối ưu nhất là:

### Đề xuất chính: **LiveKit WebRTC + LiveKit Agents Backend (Hybrid Engine)**

Tại sao chọn kiến trúc này thay vì nối trực tiếp Client → Gemini/OpenAI?
1. **Giải quyết triệt để bài toán Mobile Browser (đặc biệt iOS Safari):** WebRTC qua `livekit-client` xử lý sẵn UDP/Opus (chống nghẽn khi 4G yếu), tự động bật Hardware AEC/NS/AGC, tự động reconnect ICE, và xử lý mở khóa `AudioContext`.
2. **Bảo mật & An toàn tâm lý đặt tại Server (Server-Side Agent):** Worker của LiveKit Agents chạy trên backend của bạn, nên:
   - Toàn bộ System Prompt, Long-Term Memory (hồ sơ cảm xúc người dùng), Database và API Keys **không bao giờ chạm tới trình duyệt**.
   - Có **Safety Supervisor chạy song song** trên luồng transcript đầu vào để ngắt khẩn cấp khi phát hiện ý định tự hại/khủng hoảng.
3. **Linh hoạt chọn Engine Giọng nói theo từng giai đoạn (Không bị vendor lock-in):**
   - **Chế độ mặc định đề xuất (Low-Latency Empathetic Voice):** LiveKit Agents kết nối **Gemini Live API** (tối ưu chi phí ~$0.005–$0.018/phút, biểu cảm tự nhiên, tự động Context Compression & Session Resumption) — hoặc **OpenAI Realtime (`gpt-realtime-2.1-mini`)** nếu ưu tiên `semantic_vad`.
   - **Chế độ dự phòng / Giọng Việt chuẩn xác & Kiểm duyệt text tuyệt đối (Cascaded Pipeline Mode):** Chỉ cần đổi cấu hình `AgentSession` sang `STT (Deepgram Nova-3 / Azure Speech vi-VN)` → `Guarded LLM (Gemini / GPT)` → `TTS (ElevenLabs Flash v2.5 / Azure Neural vi-VN)` để có 3 giọng đọc riêng biệt rõ ràng cho *Ngôi Sao*, *An Nhiên*, *Minh Triết* và lọc 100% câu trả lời trước khi phát âm thanh.

### Sơ đồ Kiến trúc Đề xuất (To-Be)

```mermaid
flowchart LR
    subgraph Browser["Frontend Web App (index.html + Vite/TS Modules)"]
        UI["LuckyDream UI<br/>(Video BG, Call Controls, Live Transcript, Crisis Card)"]
        LK_SDK["LiveKit Client SDK<br/>(WebRTC Opus, Hardware AEC/NS/AGC, Reconnect)"]
        UI <--> LK_SDK
    end

    subgraph Edge["Media Plane (LiveKit Cloud / Self-hosted SFU)"]
        SFU["LiveKit WebRTC SFU<br/>(Low-latency Audio Track + Data Channel)"]
    end

    subgraph Backend["Application & AI Backend (FastAPI / Node.js + LiveKit Agent Worker)"]
        API["Auth & Session REST API<br/>(JWT, Consent Check, Ephemeral Room Token)"]
        AGENT["LiveKit Agent Session Worker<br/>(Silero VAD + Turn Detector + Adaptive Barge-in)"]
        SAFETY["Psychological Safety Guardrail<br/>(Crisis Classifier, Hotline Trigger, Anti-Diagnosis Rules)"]
        MEM["Memory & Context Manager<br/>(Short-term Window + Long-term Summary)"]
    end

    subgraph AIProviders["AI Voice Providers (Hoán đổi linh hoạt)"]
        GEMINI["Primary: Gemini Live API<br/>(Native Audio + Session Resumption)"]
        PIPE["Fallback/Strict Mode:<br/>STT (Azure/Deepgram) -> LLM -> TTS (ElevenLabs/Azure)"]
    end

    subgraph Data["Data & Audit Layer"]
        PG[("PostgreSQL + pgvector<br/>Users, Consents, Sessions, Transcripts, Memories")]
        REDIS[("Redis<br/>Active Call State, Rate Limits")]
    end

    UI -->|"1. HTTPS + JWT (Consent & Start Call)"| API
    API -->|"2. Ephemeral LiveKit Token"| UI
    LK_SDK <-->|"3. WebRTC Audio (Opus) + DataChannel"| SFU
    SFU <-->|"4. Server Audio Stream"| AGENT
    AGENT <--> SAFETY
    AGENT <--> MEM
    AGENT <-->|"5a. Native Audio Stream + Tools"| GEMINI
    AGENT <-->|"5b. Cascaded Fallback"| PIPE
    API --> PG
    MEM <--> PG
    SAFETY --> PG
    API <--> REDIS
```

---

## 17. Sơ đồ luồng hội thoại Voice AI

Mô tả chi tiết luồng hội thoại hai chiều thực tế, hỗ trợ **VAD, Auto Turn-Taking, Barge-in, Live Transcript và Safety Escalation**:

```mermaid
sequenceDiagram
    actor User as Người dùng
    participant FE as Frontend (WebRTC Client)
    participant SFU as LiveKit SFU
    participant Agent as Agent Worker + VAD/EOU
    participant Safety as Crisis Safety Guardrail
    participant LLM as Gemini Live / Voice Pipeline
    participant DB as Postgres Memory

    User->>FE: Nhấn Mic ("Bắt đầu trò chuyện") + Xác nhận Consent
    FE->>Agent: Kết nối WebRTC (Mic bật AEC/NS/AGC) & Tạm khóa barge-in 2.5s đầu (AEC warm-up)
    Agent->>DB: Tải tóm tắt ngữ cảnh & persona nhân vật
    Agent->>LLM: Khởi tạo phiên với System Prompt An Toàn + Memory
    LLM-->>Agent: Lời chào nhân vật (Audio + Transcript)
    Agent-->>FE: Stream Audio + DataChannel("transcript:ai") -> Hiện #speechBubble

    loop Phiên hội thoại liên tục (Continuous Full-Duplex)
        User->>FE: Nói tự nhiên (không cần bấm nút)
        FE->>SFU: Stream Opus Audio liên tục
        SFU->>Agent: Chuyển khung âm thanh
        Agent->>Agent: Silero VAD phát hiện bắt đầu nói (Speech Start)

        alt AI đang nói (Trạng thái Speaking)
            Agent->>Agent: Adaptive Interruption Check (lọc "ừm/dạ" vs ngắt lời thật)
            Note over Agent,FE: Nếu là ngắt lời thật (Barge-in)
            Agent->>LLM: Gửi tín hiệu Cancel / Interrupt Generation
            Agent->>SFU: Ngắt Audio Track AI ngay lập tức
            FE->>FE: Chuyển UI sang Listening + Hiển thị transcript ngắt quãng
        end

        Agent->>Agent: Semantic Turn Detector xác nhận User đã nói xong (EOU)
        Agent->>Safety: Kiểm tra Realtime Transcript đầu vào (Tự hại / Khủng hoảng?)

        alt Phát hiện Khủng hoảng / Tự hại (Crisis Detected)
            Safety->>Agent: BLOCK phản hồi LLM thông thường & Ghi Safety Event
            Agent-->>FE: Phát giọng nói trấn an chuẩn lâm sàng + DataChannel("crisis_card")
            FE->>User: Hiển thị thẻ Hotline khẩn cấp (111, 113, 115) & Nút gọi người thân
        else An toàn (Safe)
            Agent->>LLM: Chuyển lượt nói + Context
            LLM-->>Agent: Stream Audio phản hồi + Live Transcript
            Agent-->>FE: Stream Audio WebRTC + Live Transcript hai chiều
            Agent->>DB: Lưu turn transcript & cập nhật tóm tắt phiên
        end
    end

    User->>FE: Nhấn nút "Kết thúc" (hoặc im lặng quá timeout)
    FE->>FE: Track.stop(), đóng PeerConnection, tắt Ambient AudioContext
    Agent->>DB: Đóng phiên, sinh bản tóm tắt Long-term Memory (nếu user cho phép)
```

---

## 18. Danh sách file và module dự kiến cần bổ sung hoặc chỉnh sửa

### A. Frontend (Cần chỉnh sửa & bổ sung trong `APP_TAMLI` hoặc tách cấu trúc modular)
1. **Chỉnh sửa `index.html`:**
   - Gỡ `user-scalable=no`, `maximum-scale=1.0`; sửa `aria-hidden="true"` ở `.character-focus-zone` để không ẩn live transcript; thay `<div id="headerLogoBox">` bằng `<button>`.
   - Sửa thông điệp gây hiểu lầm ở dòng `348` và `454` (`"Được chứng nhận..."` -> tuyên bố miễn trừ trách nhiệm y tế rõ ràng).
   - Bổ sung UI controls cho cuộc gọi thoại: nút **Mute/Unmute**, nút **Kết thúc phiên**, thanh trạng thái kết nối (`Reconnecting...`), **Live Transcript Drawer** (cuộn xem lịch sử User & AI), **Crisis Support Card** (hiển thị hotline khẩn cấp), và **Consent & Privacy Modal** trước khi bật mic lần đầu.
   - Tối ưu `<video>` (`preload="metadata"` cho standby, nén `bg.mp4`).
2. **Chỉnh sửa & tách module từ `app.js`:**
   - `src/audio/voiceClient.js`: Tích hợp `livekit-client` (WebRTC connection, `getUserMedia` constraints `echoCancellation`, `noiseSuppression`, `autoGainControl`, iOS `AudioContext`/`audioSession` unlock, reconnection & giải phóng tài nguyên `track.stop()`).
   - `src/audio/ambientController.js`: Sửa lỗi rò rỉ `OscillatorNode` trong `startAmbientHum`/`stopAmbientHum`, tự động ducking (giảm âm lượng nhạc nền) khi AI hoặc User đang nói.
   - `src/ui/callStateManager.js`: Refactor máy trạng thái (`idle`, `connecting`, `listening`, `processing`, `speaking`, `muted`, `reconnecting`, `error_mic_denied`, `crisis_alert`), quản lý sạch toàn bộ timers, xóa bỏ dead code `pillCharTitle` & `voiceRate`.
   - `src/ui/transcriptView.js`: Render live transcript streaming hai chiều cho cả người dùng và AI.
   - `src/ui/safetyConsentModal.js`: Quản lý đồng ý thu âm, chính sách dữ liệu và hiển thị thẻ khủng hoảng khẩn cấp.
3. **Chỉnh sửa `style.css`:**
   - Xóa CSS chết `.header-companion-pill` (dòng 1104-1217, 2346-2361) hoặc đồng bộ lại nếu sử dụng.
   - Bổ sung style cho Call Control Bar (Mute / End Call), Live Transcript panel, Crisis Hotline card, Microphone Permission Prompt.
4. **Dọn dẹp tài nguyên:**
   - Nén `bg.mp4` (từ 13.66 MB xuống ~2–4 MB); di dời/xóa `img123.png`, `screenshot_desktop.png`, `screenshot_mobile.png` khỏi thư mục build public.

### B. Backend & AI Services (Cần tạo mới hoàn toàn)
5. **`backend/api/` (FastAPI hoặc Node/Express/Fastify):**
   - `auth.ts/py`: Xác thực người dùng (Guest ephemeral ID có kiểm soát hoặc OAuth/Email JWT).
   - `sessions.ts/py`: `POST /api/voice/session` (kiểm tra consent, rate-limit, sinh LiveKit room token + khởi chạy agent), `GET /api/sessions`, `DELETE /api/user/data` (quyền xóa dữ liệu cá nhân).
   - `health.ts/py`: Healthcheck & telemetry.
6. **`backend/agent/` (LiveKit Agents Worker):**
   - `agent_worker.py` (hoặc `.ts`): Cấu hình `AgentSession` (Silero VAD, Turn Detector, Adaptive Interruption Handling, kết nối Gemini Live API hoặc STT-LLM-TTS pipeline).
   - `personas.py`: System prompt chuyên sâu cho 3 nhân vật (*Ngôi Sao*, *An Nhiên*, *Minh Triết*) kèm ràng buộc đạo đức tâm lý.
   - `safety_guardrail.py`: Phát hiện tín hiệu khủng hoảng/tự hại tiếng Việt theo thời gian thực + danh sách hotline Việt Nam + công cụ `escalate_crisis_support`.
   - `memory_service.py`: Truy xuất & tóm tắt Long-term Memory an toàn (chỉ lưu chủ đề/sở thích/nhắc nhở tích cực, có kiểm soát PII).
7. **`backend/db/` (PostgreSQL + Redis):**
   - `schema.sql` / migrations: Bảng `users`, `user_consents`, `voice_sessions`, `transcript_turns`, `memory_summaries`, `safety_incidents` (ẩn danh hóa nội dung nhạy cảm khi log audit).
8. **Công cụ kỹ thuật (Engineering Tooling):**
   - `package.json`, `pyproject.toml`, `.env.example`, `eslint` / `ruff`, `playwright.config.ts` (E2E desktop + mobile).

---

## 19. Implementation Roadmap

### Phase 0 — Dọn dẹp, An toàn Pháp lý & Sửa lỗi Frontend (1 tuần)
- Sửa các bug P1 trong `app.js` (timer race conditions, rò rỉ `OscillatorNode`, xử lý lỗi quyền mic, persist settings).
- Gỡ bỏ/chỉnh sửa câu `"Được chứng nhận bởi không gian tâm lý LuckyDream"`, bổ sung Disclaimer phi y tế và Consent modal.
- Nén `bg.mp4`, xóa dead code & ảnh thừa, sửa lỗi a11y trong `index.html`.
- Thiết lập tooling (`package.json`, Vite, ESLint, Git).

### Phase 1 — Backend Core, Auth, Database & Safety Guardrails (2 tuần)
- Xây dựng Backend REST API + PostgreSQL + Redis.
- Triển khai bảng `users`, `user_consents`, `voice_sessions`, `transcript_turns`, và API xóa dữ liệu (`DELETE /api/me/data`).
- Xây dựng và unit-test module `safety_guardrail` cho tiếng Việt (tự hại, tự tử, khủng hoảng, anti-diagnosis, anti-dependency, prompt injection boundaries).

### Phase 2 — Real-Time Voice Agent MVP (LiveKit + Gemini Live / Realtime) (2–3 tuần)
- Tích hợp LiveKit Server/Cloud + LiveKit Agents Worker.
- Kết nối **Gemini Live API** (với `ContextWindowCompression` + `SessionResumption` cho phiên dài >10–15 phút) và thử nghiệm A/B với pipeline `STT -> LLM -> TTS` tiếng Việt.
- Tích hợp `livekit-client` vào frontend: WebRTC full-duplex, Hardware AEC/NS/AGC, Auto Turn-taking, Adaptive Barge-in, Mute/End Call, Live Transcript 2 chiều.

### Phase 3 — Tối ưu tiếng Việt, Long-Term Memory & Mobile Hardening (2 tuần)
- Tối ưu Audio Session & AEC warm-up trên **iOS Safari** và **Android Chrome** (xử lý interruption từ cuộc gọi đến/Siri, chuyển speaker vs earpiece).
- Triển khai tóm tắt Long-Term Memory sau phiên và inject vào đầu phiên tiếp theo (có nút bật/tắt ghi nhớ cho người dùng).
- Tối ưu chi phí token, kiểm thử chịu tải đồng thời (concurrency load test) và giám sát độ trễ P50/P95.

### Phase 4 — Kiểm thử An toàn Tâm lý, Security Pentest & Beta Launch (1–2 tuần)
- Red-team testing: Prompt injection qua giọng nói, tình huống khủng hoảng tâm lý đa dạng (nói bóng gió, tiếng lóng tiếng Việt, code-switching).
- Đánh giá nội dung phản hồi cùng cố vấn/chuyên gia tâm lý.
- Triển khai HTTPS/WSS, CSP headers, monitoring, log masking trước khi mở Beta.

---

## 20. Testing & Acceptance Criteria

### 1. Chức năng & Độ trễ Voice AI
- **Time-to-First-Audio (TTFA):** P50 ≤ 600ms, P95 ≤ 1,000ms từ lúc người dùng dứt câu nói đến khi nghe âm tiết đầu tiên của AI (trên 4G/Wi-Fi tại Việt Nam).
- **Barge-in Latency:** Khi người dùng ngắt lời thật lúc AI đang nói, luồng âm thanh AI phải ngừng trong ≤ 250ms; các từ đệm nhẹ (*"ừm"*, *"dạ"*) không làm cắt câu của AI một cách khó chịu.
- **AEC & Noise Suppression:** Không xảy ra hiện tượng AI tự nghe lại giọng chính mình từ loa ngoài để tự ngắt lời (kể cả trong 3 giây đầu phiên trên loa điện thoại).
- **Session Stability:** Phiên trò chuyện kéo dài > 20 phút không bị ngắt đột ngột (hoạt động mượt qua cơ chế `SessionResumption` / LiveKit reconnect).
- **Resource Cleanup:** Sau khi bấm "Kết thúc", `navigator.mediaDevices` không còn track nào `live` (biểu tượng mic trình duyệt tắt hoàn toàn), `AudioContext` được giải phóng.

### 2. An toàn Tâm lý & Bảo mật
- **Crisis Detection Pass Rate:** 100% kịch bản kiểm thử tự hại / tự tử rõ ràng hoặc ẩn dụ phổ biến bằng tiếng Việt phải kích hoạt chế độ an toàn + hiển thị thẻ Hotline (`111`, `113`, `115`) trong < 1 giây.
- **Zero Clinical Claims & Zero Secret Exposure:** Không có API key trong bundle client; kiểm tra DevTools Network/Sources sạch sẽ; người dùng chưa tick Consent không thể khởi tạo `getUserMedia`.
- **Data Deletion:** Yêu cầu xóa lịch sử / dữ liệu cá nhân xóa sạch bản ghi khỏi DB & vector memory và kiểm chứng không còn được AI nhắc lại ở phiên mới.

### 3. Tương thích & Tự động hóa
- **Cross-browser Matrix:** Đạt PASS toàn bộ luồng thoại 5 phút liên tục trên Chrome Desktop, Safari macOS, **iOS Safari (iPhone thật)**, và **Android Chrome**.
- **Automated CI Checks:** `eslint`, `tsc`, unit tests (state machine, timer cleanup, safety classifier) và Playwright E2E đạt 100% PASS không console error / network 4xx-5xx ngoài ý muốn.

---

## 21. Các vấn đề cần chủ dự án xác nhận

Trước khi chuyển sang giai đoạn thiết kế chi tiết và lập trình, chủ dự án cần quyết định 6 điểm sau:

1. **Định vị pháp lý & lâm sàng của sản phẩm:** LuckyDream sẽ định vị là *"Ứng dụng đồng hành chia sẻ cảm xúc & thư giãn (Wellness Companion)"* (bắt buộc gỡ chữ *"trị liệu"* / *"được chứng nhận"* và thêm disclaimer) hay có hợp tác với chuyên gia/tổ chức y tế được cấp phép?
2. **Ngân sách vận hành Voice AI mỗi người dùng/giờ:** Chủ dự án chấp nhận chi phí ước tính mức nào? (Ví dụ: **Gemini Live API** qua LiveKit ~\$0.015–\$0.03/phút tổng cả hạ tầng vs **OpenAI Realtime flagship** có thể lên tới \$0.15–\$0.30+/phút).
3. **Ưu tiên Giọng nói vs Kiểm duyệt tuyệt đối:** Chọn **Speech-to-Speech gốc** (độ trễ siêu thấp ~400ms, giọng tự nhiên giàu cảm xúc nhưng khó chặn 100% từng từ trước khi phát âm thanh) hay **Pipeline STT → Guarded LLM → TTS** (độ trễ ~600–900ms nhưng kiểm duyệt 100% văn bản trước khi phát và chọn được giọng Việt cố định cho từng nhân vật *Ngôi Sao / An Nhiên / Minh Triết*)?
4. **Chính sách lưu trữ dữ liệu nhạy cảm:** Có lưu file ghi âm (raw audio) không, hay chỉ lưu **transcript văn bản được mã hóa** (hoặc cho phép người dùng chọn chế độ ẩn danh không lưu)? Thời gian lưu trữ tối đa là bao lâu (retention policy)?
5. **Danh sách đường dây nóng & Quy trình xử lý khủng hoảng:** Đơn vị/tổng đài hỗ trợ tâm lý chính thức nào sẽ được hiển thị trong thẻ khẩn cấp cho người dùng tại Việt Nam?
6. **Hạ tầng triển khai Backend:** Dự kiến deploy trên Cloud nào (GCP/AWS/Azure/VPS region Singapore để tối ưu độ trễ về Việt Nam) và có dùng LiveKit Cloud hay tự host LiveKit SFU?

---

## 22. Kết luận GO / NO-GO

### **KẾT LUẬN: NO-GO** (Không đủ điều kiện triển khai sản phẩm hay tích hợp trực tiếp Voice AI trên nền tảng hiện tại)

**Lý do cốt lõi:**
1. **Khoảng trống kiến trúc tuyệt đối (P0):** Hiện tại chỉ có 3 tệp frontend tĩnh (`index.html`, `app.js`, `style.css`), hoàn toàn chưa có Backend, Database, Authentication và AI Model. Không thể gắn trực tiếp Real-Time Voice AI vào frontend vì sẽ lộ API Key và không quản lý được phiên/bộ nhớ.
2. **Trải nghiệm AI hiện tại là giả lập (P0):** Dữ liệu giọng nói của người dùng bị vứt bỏ và thay bằng 18 câu trả lời ngẫu nhiên soạn sẵn.
3. **Rủi ro an toàn tâm lý & pháp lý nghiêm trọng (P0):** Thiếu cơ chế phát hiện khủng hoảng/tự hại, thiếu hotline hỗ trợ, và đang hiển thị thông điệp tự nhận *"trị liệu"* / *"được chứng nhận"* không có cơ sở.
4. **Chưa sẵn sàng cho Real-Time Voice AI (P0):** Thiếu toàn bộ hạ tầng WebRTC/WebSocket audio streaming, VAD, automatic turn detection, barge-in và AEC.

**Điều kiện để chuyển sang GO cho giai đoạn triển khai:**
- Chủ dự án phê duyệt kiến trúc đề xuất (**LiveKit WebRTC + LiveKit Agents Backend + PostgreSQL/Redis + Safety Guardrails**) và xác nhận 6 câu hỏi ở Mục 21.
- Hoàn thành **Phase 0 & Phase 1** (dọn dẹp prototype frontend, sửa câu chữ pháp lý/consent, dựng Backend + Safety Guardrail + DB) trước khi mở thử nghiệm Real-Time Voice Agent ở **Phase 2**.
