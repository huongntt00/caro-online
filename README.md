# Cờ Caro Online

Ứng dụng web chơi Cờ Caro (Gomoku 15×15) trực tuyến thời gian thực dùng **Node.js + Express + Socket.IO**.

## Tính năng
- Chơi Online thời gian thực (tạo phòng, gửi link mời `?room=CODE`, ghép trận nhanh, phòng công khai).
- Luật chặn 2 đầu (Caro Việt Nam) hoặc Tự do (5 quân liên tiếp).
- Đồng hồ đếm ngược mỗi lượt, xin đi lại, đầu hàng, đổi lượt X/O khi chơi lại, trò chuyện trực tiếp.
- Đấu với AI 3 cấp độ (Dễ / Trung bình / Khó) và chế độ 2 người trên 1 máy.

## Chạy cục bộ
```bash
npm install
npm start
```
Mở `http://localhost:3000`.

## Deploy miễn phí trên Render
1. Push repository này lên GitHub.
2. Vào [Render](https://render.com) → **New +** → **Web Service** (hoặc **Blueprint** dùng sẵn `render.yaml`).
3. Chọn repo này → **Build Command**: `npm install`, **Start Command**: `npm start`, **Instance Type**: `Free`.
