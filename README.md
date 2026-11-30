# Đấu Cờ Online — Cờ Tướng & Cờ Vua (2 Người Chơi)

Ứng dụng web gồm 2 phần tách biệt (**Cờ Tướng** và **Cờ Vua**), cho phép 2 người chơi trên 2 máy khác nhau tạo phòng bằng mã phòng hoặc link mời. Toàn bộ nước đi được kiểm tra hợp lệ ở phía server bằng Socket.IO.

## Cài đặt & Chạy

```bash
npm install
npm start
```

Mặc định server chạy ở cổng `3000` (có thể đổi bằng biến môi trường `PORT`). Khi khởi động, terminal sẽ in ra địa chỉ truy cập trên máy hiện tại (`http://localhost:3000`) và địa chỉ mạng LAN (`http://<LAN-IP>:3000`).

Chạy kiểm thử tự động:

```bash
npm test
```

## Cách chơi giữa 2 máy khác nhau

### 1. Cùng mạng Wi-Fi / LAN
1. Trên máy chạy server, xem địa chỉ `Mang LAN: http://<LAN-IP>:3000` được in trong terminal.
2. Nếu máy khác không kết nối được, hãy mở cổng `3000` (TCP Inbound) trong **Windows Defender Firewall** trên máy chạy server.
3. Người chơi 1 mở trình duyệt vào `http://localhost:3000`, chọn **Cờ Tướng** hoặc **Cờ Vua**, bấm **Tạo phòng mới** để lấy mã phòng (6 ký tự) hoặc bấm **Sao chép link**.
4. Người chơi 2 trên máy khác mở `http://<LAN-IP>:3000`, chọn đúng môn cờ và nhập mã phòng (hoặc mở trực tiếp link mời).

### 2. Chơi qua Internet (khác mạng)
- **Cách 1 (Tunnel nhanh)**: Cài [Cloudflare Tunnel (`cloudflared`)](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/) hoặc `ngrok`:
  ```bash
  ngrok http 3000
  ```
  Sau đó gửi đường dẫn `https://...` cho người chơi còn lại.
- **Cách 2 (Deploy miễn phí)**: Đẩy mã nguồn lên **Render**, **Railway** hoặc **Fly.io** (chạy lệnh `npm start`, hỗ trợ WebSocket/Socket.IO).

## Đưa lên Internet bằng Render (miễn phí)

Nếu bạn muốn có **link cố định** gửi cho bạn bè chơi khác mạng mà không cần mở máy tính cá nhân làm server:

1. **Đưa code lên GitHub** (không cần cài Git):
   - Tạo tài khoản tại [github.com](https://github.com) rồi bấm **New repository**, đặt tên (ví dụ `dau-co-online`), chọn **Public** và bấm **Create repository**.
   - Bấm link **uploading an existing file**.
   - Mở thư mục `board-games-upload` (đã loại sẵn `node_modules/`), chọn **tất cả các file và thư mục bên trong** (`package.json`, `package-lock.json`, `server.js`, `render.yaml`, `README.md`, `public/`, `shared/`, `test/`, và `.gitignore` nếu bật hiển thị file ẩn) rồi kéo thả vào GitHub, sau đó bấm **Commit changes**.
2. **Kết nối với Render**:
   - Đăng nhập [render.com](https://render.com) bằng tài khoản GitHub.
   - Bấm **New + → Web Service** (hoặc **New + → Blueprint** để dùng sẵn file `render.yaml`).
   - Nếu chọn **Web Service**, điền:
     - **Runtime**: `Node`
     - **Build Command**: `npm install`
     - **Start Command**: `npm start`
     - **Instance Type**: **Free**
   - Bấm **Create Web Service** và chờ build xong.
3. **Chơi trên 2 máy**:
   - Sau khi triển khai thành công, bạn sẽ có link dạng `https://dau-co-online.onrender.com`.
   - Gửi link này cho bạn bè: một người chọn **Cờ Tướng** hoặc **Cờ Vua** → **Tạo phòng mới**, người còn lại mở link mời hoặc nhập mã phòng 6 ký tự.

### Lưu ý khi dùng gói Render Free
- Server sẽ tự **ngủ** sau khoảng **15 phút** không có người truy cập; lần mở đầu tiên sau khi ngủ có thể mất **30–60 giây** để khởi động lại.
- Khi server ngủ hoặc khởi động lại, các phòng đang chơi sẽ bị mất (vì dữ liệu phòng lưu trong bộ nhớ RAM).
- Khi muốn cập nhật giao diện/tính năng, chỉ cần upload lại file mới lên GitHub, Render sẽ tự động build và deploy lại.
