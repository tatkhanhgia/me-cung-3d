# Mê Cung 3D — Truy Tìm Lối Thoát

Trò chơi mê cung góc nhìn thứ nhất 3D (First-Person 3D Maze) xây dựng bằng **Three.js + Vite**, lấy cảm hứng từ `mazegame.app` và tích hợp đầy đủ **ZingMe GTK Portal SDK** (Cloud Save, Bảng Xếp Hạng, Hồ Sơ người chơi).

## Tính năng nổi bật

- **6 cấp độ địa hình mê cung đa dạng**:
  1. **Mê cung Cổ điển** (7×7 vuông — không vòng lặp, khởi động làm quen)
  2. **Hành lang Ngoằn ngoèo** (11×11 vuông — nhiều ngõ cụt & nhánh đánh lạc hướng)
  3. **Mê cung Đồng tâm** (5 vòng tròn đồng tâm — xuất phát từ ngoài rìa, tìm lối thoát ở tâm)
  4. **Tổ ong Lục giác** (61 ô lục giác — 6 hướng di chuyển, đòi hỏi định hướng không gian)
  5. **Mê cung Phức hợp** (15×15 vuông có vòng lặp — dễ đi lòng vòng nếu không đánh dấu)
  6. **Đại Mê cung** (19×19 vuông có vòng lặp — thử thách tốc độ và trí nhớ đỉnh cao)
- **Hệ thống 10 bình xịt sơn Neon (phím `1`–`9`, `0`)**:
  - `1` Dấu tích xanh (`✓`) · `2` Mũi tên hướng (`→`, nhấn `Q`/`R` hoặc click phải để đổi hướng Trái/Phải/Thẳng) · `3` Dấu X đỏ (`✕`) · `4` Dấu hỏi (`?`) · `5` Đầu lâu · `6` Ngôi sao · `7` Vòng lặp · `8` Dấu chân · `9` Ngôi nhà · `0` Lối thoát.
  - Phím `F` / `Space` / Chuột trái để xịt lên tường, `E` để xóa dấu xịt. Mỗi cấp độ có giới hạn số bình xịt (xóa không hoàn lại bình xịt!).
- **Seed bản đồ xác định**: Nhập mã seed bất kỳ để chơi cùng bản đồ với bạn bè, hoặc nhấn đổi bản đồ mới ngẫu nhiên.
- **Bản đồ Top-Down khi về đích**: Hiển thị toàn bộ mê cung từ trên xuống, vết đường bạn đã đi, dấu bình xịt, bật/tắt đường đi ngắn nhất (BFS), phát lại hành trình (Replay Path), kéo/phóng to thu nhỏ và thống kê hiệu suất.
- **Âm thanh WebAudio tổng hợp**: 3 bản nhạc nền không gian (Êm dịu / Mưa rơi / Bình minh) + hiệu ứng bước chân, tiếng xịt sơn, xóa sơn, chiến thắng.
- **Hỗ trợ Máy tính & Điện thoại**: Pointer Lock (WASD + Shift chạy + Chuột nhìn) trên Desktop và cần điều khiển cảm ứng kép (Virtual Joystick + vuốt nhìn + nút Xịt/Xóa/Chạy) trên Mobile.
- **Tích hợp ZingMe GTK**: Tự động nhận diện tài khoản ZingMe, đồng bộ Cloud Save (thành tích, lịch sử seed, cài đặt) và gửi điểm lên Bảng Xếp Hạng ZingMe.

## Phát triển & Build

```bash
npm install
npm run dev
npm run build
```
