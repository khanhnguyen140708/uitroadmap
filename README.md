<div align="center">

<img src="uit_map_favicon.jpg" alt="UIT Roadmap Logo" width="110" style="border-radius: 20px;" />

# UIT Roadmap

**Hệ thống theo dõi học phần & lập kế hoạch học tập cho sinh viên Trường Đại học Công nghệ Thông tin (UIT — ĐHQG-HCM)**

Hỗ trợ **116 chương trình đào tạo** (K17–K21, năm 2022–2026) • Đồng bộ đám mây qua Google / Firebase • Kéo thả trực quan

<p>
  <a href="https://uit-roadmap.web.app">
    <img src="https://img.shields.io/website?url=https%3A%2F%2Fuit-roadmap.web.app&up_message=online&down_message=offline&style=for-the-badge&label=Live%20Demo&color=22c55e" alt="Live Demo Status" />
  </a>
  <a href="https://github.com/khanhnguyen140708/uitroadmap/blob/main/LICENSE">
    <img src="https://img.shields.io/github/license/khanhnguyen140708/uitroadmap?style=for-the-badge&color=3b82f6" alt="License" />
  </a>
  <a href="https://github.com/khanhnguyen140708/uitroadmap/stargazers">
    <img src="https://img.shields.io/github/stars/khanhnguyen140708/uitroadmap?style=for-the-badge&color=f59e0b" alt="GitHub Stars" />
  </a>
  <a href="https://github.com/khanhnguyen140708/uitroadmap/network/members">
    <img src="https://img.shields.io/github/forks/khanhnguyen140708/uitroadmap?style=for-the-badge&color=8b5cf6" alt="GitHub Forks" />
  </a>
</p>

<p>
  <img src="https://img.shields.io/github/last-commit/khanhnguyen140708/uitroadmap?style=flat-square&label=C%E1%BA%ADp%20nh%E1%BA%ADt%20g%E1%BA%A7n%20nh%E1%BA%A5t" alt="Last Commit" />
  <img src="https://img.shields.io/github/commit-activity/m/khanhnguyen140708/uitroadmap?style=flat-square&label=Commit%2Fth%C3%A1ng" alt="Commit Activity" />
  <img src="https://img.shields.io/github/repo-size/khanhnguyen140708/uitroadmap?style=flat-square&label=Dung%20l%C6%B0%E1%BB%A3ng" alt="Repo Size" />
  <img src="https://img.shields.io/github/languages/top/khanhnguyen140708/uitroadmap?style=flat-square&label=Ng%C3%B4n%20ng%E1%BB%AF%20ch%C3%ADnh" alt="Top Language" />
  <img src="https://img.shields.io/github/issues/khanhnguyen140708/uitroadmap?style=flat-square&label=Issues" alt="Open Issues" />
  <img src="https://img.shields.io/github/issues-pr/khanhnguyen140708/uitroadmap?style=flat-square&label=PRs" alt="Open PRs" />
</p>

<p>
  <a href="https://uit-roadmap.web.app"><strong>Truy cập Live Demo »</strong></a>
  ·
  <a href="https://github.com/khanhnguyen140708/uitroadmap/issues/new?labels=bug">Báo lỗi</a>
  ·
  <a href="https://github.com/khanhnguyen140708/uitroadmap/issues/new?labels=enhancement">Đề xuất tính năng</a>
  ·
  <a href="https://portal.uit.edu.vn/chuong-trinh-dao-tao">Nguồn CTĐT UIT</a>
</p>

</div>

---

## Mục lục

- [Tính năng nổi bật](#tính-năng-nổi-bật)
- [Quy mô dữ liệu CTĐT](#quy-mô-dữ-liệu-ctđt)
- [Công nghệ sử dụng](#công-nghệ-sử-dụng)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Chạy local & tự triển khai (Self-host)](#chạy-local--tự-triển-khai-self-host)
- [Bảo mật & đồng bộ dữ liệu](#bảo-mật--đồng-bộ-dữ-liệu)
- [Đóng góp](#đóng-góp)
- [Ghi nhận & Tham khảo (Credits)](#ghi-nhận--tham-khảo-credits)
- [Thống kê repository](#thống-kê-repository)
- [Giấy phép](#giấy-phép)

---

## Tính năng nổi bật

- **Đa chương trình đào tạo**: Tích hợp sẵn **116 CTĐT** của UIT từ K17 (2022) đến K21 (2026), nạp động theo chương trình người dùng chọn.
- **4 không gian làm việc liên kết chặt chẽ**:
  1. **Chương trình đào tạo (`index.html`)**: Tổng quan các khối kiến thức, bảng tra cứu toàn bộ học phần (tìm kiếm, lọc theo nhóm kiến thức & trạng thái), và chế độ **Lộ trình chuẩn 8 học kỳ**.
  2. **Học phần thực tế (`tracker.html`)**: Theo dõi các kỳ *Đã học* / *Đang học*, tự động tính tín chỉ tích lũy, tín chỉ còn thiếu, thanh tiến độ theo từng khối kiến thức, hỗ trợ kéo thả môn giữa các kỳ.
  3. **Dự kiến kỳ sau (`planner.html`)**: Kéo thả môn học từ danh mục có tìm kiếm không dấu, tự tính tổng TC (LT/TH), cảnh báo khi vượt giới hạn **24 TC/kỳ**, hỗ trợ thêm **môn tự chọn tự do**, và nút **Chốt sang thực tế →** khi hoàn tất đăng ký học phần.
  4. **Xếp TKB (`tkb.html`)**: Chọn lớp học phần theo giảng viên ưng ý, xem trước buổi học trong tuần khi di chuột, phát hiện trùng lịch, lọc theo khoa/thứ/buổi/HTGD/môn dự kiến, tìm kiếm tiếng Việt phân biệt dấu thông minh, sao chép nhanh danh sách mã lớp.
- **Đăng nhập Google & đồng bộ Cloud**: Dữ liệu được lưu riêng cho từng tài khoản trên **Cloud Firestore**, kết hợp `localStorage` để phản hồi nhanh.
- **Sao lưu & khôi phục**: Hỗ trợ **Xuất / Nhập JSON** mọi lúc ngay trên thanh công cụ.
- **Giao diện hiện đại**: Chế độ **Sáng / Tối** (Dark/Light mode), responsive, không phụ thuộc build tool hay framework nặng.

---

## Quy mô dữ liệu CTĐT

Dữ liệu được trích xuất từ [Cổng thông tin đào tạo UIT](https://portal.uit.edu.vn/chuong-trinh-dao-tao) với tổng cộng **116 chương trình đào tạo** (**6.805 lượt học phần**).

<details>
<summary><strong>Xem thống kê chi tiết theo hệ đào tạo & khóa</strong></summary>

#### Theo hệ đào tạo

| Hệ đào tạo | Số lượng CTĐT |
| :--- | :---: |
| Chính quy | 55 |
| Hệ từ xa | 21 |
| Tiếng Anh / Tiên tiến / Việt Nhật | 15 |
| Liên kết quốc tế | 12 |
| VB2 & Liên thông | 10 |
| Cử nhân tài năng | 3 |
| **Tổng cộng** | **116** |

#### Theo khóa tuyển sinh

| Khóa | Số lượng CTĐT |
| :--- | :---: |
| Khoá 21 (2026) | 30 |
| Khoá 20 (2025) | 25 |
| Khoá 19 (2024) | 23 |
| Khoá 18 (2023) | 19 |
| Khoá 17 (2022) | 19 |

</details>

---

## Công nghệ sử dụng

<p>
  <img src="https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white" alt="HTML5" />
  <img src="https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white" alt="CSS3" />
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript" />
  <img src="https://img.shields.io/badge/Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black" alt="Firebase" />
  <img src="https://img.shields.io/badge/Firestore-039BE5?style=for-the-badge&logo=googlecloud&logoColor=white" alt="Cloud Firestore" />
</p>

- **Frontend**: Thuần HTML5, CSS3 (CSS Variables cho Sáng/Tối), Vanilla JavaScript — zero build step.
- **Typography**: Google Fonts (`Inter`, `JetBrains Mono`).
- **Backend / Auth / Hosting**: Firebase Authentication (Google Sign-In), Cloud Firestore, Firebase Hosting.

---

## Cấu trúc thư mục

```text
uitroadmap/
├── index.html               # Trang 1: Chương trình đào tạo & lộ trình chuẩn
├── tracker.html             # Trang 2: Học phần thực tế (Đã học / Đang học)
├── planner.html             # Trang 3: Dự kiến kỳ sau (kéo thả + chốt sang thực tế)
├── tkb.html                 # Trang 4: Xếp thời khóa biểu dự kiến theo giảng viên
├── data/
│   └── tkb-data.json        # Dữ liệu thời khóa biểu dùng chung (chuẩn ĐKHP UIT)
├── css/
│   └── styles.css           # Hệ thống giao diện Sáng / Tối, responsive, modal & gate
├── js/
│   ├── programs/            # 116 file dữ liệu CTĐT (K17–K21)
│   ├── programs-index.js    # Chỉ mục toàn bộ CTĐT (tên, mã, khóa, hệ, đường dẫn file)
│   ├── program-loader.js    # Bộ nạp động dữ liệu CTĐT theo lựa chọn người dùng
│   ├── data.js              # Dữ liệu CTĐT mặc định (dự phòng)
│   ├── store.js             # Quản lý trạng thái localStorage + Xuất/Nhập JSON
│   ├── firebase-config.js   # Cấu hình Firebase Web App
│   ├── firebase-sync.js     # Đồng bộ dữ liệu học tập lên Cloud Firestore
│   ├── app-gate.js          # Màn hình đăng nhập Google & chọn CTĐT dùng chung
│   ├── curriculum.js        # Logic trang Chương trình đào tạo
│   ├── tracker.js           # Logic trang Học phần thực tế
│   ├── planner.js           # Logic trang Dự kiến kỳ sau
│   └── tkb.js               # Logic trang Xếp TKB (xem trước, lọc GV, kiểm tra trùng)
├── firebase.json            # Cấu hình Firebase Hosting & headers
├── firestore.rules          # Quy tắc bảo mật Firestore theo UID người dùng
├── firestore.indexes.json   # Index cho Firestore
├── .firebaserc              # Liên kết Firebase project
├── uit_map_favicon.jpg      # Biểu tượng dự án
├── LICENSE                  # Giấy phép MIT
└── README.md
```

---

## Chạy local & tự triển khai (Self-host)

Vì dự án không dùng bundler, bạn chỉ cần một static HTTP server bất kỳ để chạy thử trên máy local:

```bash
# 1. Clone repository
git clone https://github.com/khanhnguyen140708/uitroadmap.git
cd uitroadmap

# 2. Chạy static server (chọn 1 trong các cách sau)
npx serve .
# hoặc với Python:
python -m http.server 8080
```

Sau đó mở trình duyệt tại địa chỉ `http://localhost:3000` (hoặc `http://localhost:8080`).

<details>
<summary><strong>Hướng dẫn tự triển khai lên Firebase của riêng bạn</strong></summary>

1. Tạo một project mới trên [Firebase Console](https://console.firebase.google.com/).
2. Bật **Authentication → Sign-in method → Google**.
3. Thêm domain deploy (và `localhost` nếu test local) vào **Authentication → Settings → Authorized domains**.
4. Tạo **Cloud Firestore** ở chế độ *Production*.
5. Cập nhật thông tin project của bạn trong `js/firebase-config.js` và `.firebaserc`.
6. Deploy rules và hosting bằng Firebase CLI:

```bash
# Deploy Firestore security rules
npx firebase-tools deploy --only firestore:rules

# Deploy Firebase Hosting
npx firebase-tools deploy --only hosting
```

</details>

---

## Bảo mật & đồng bộ dữ liệu

Mỗi người dùng chỉ có quyền đọc/ghi duy nhất document thuộc UID của chính mình trong Cloud Firestore (xem chi tiết tại [`firestore.rules`](firestore.rules)):

```js
match /users/{userId} {
  allow read, write: if request.auth != null && request.auth.uid == userId;
}
```

Mọi collection khác đều bị chặn truy cập mặc định.

---

## Đóng góp

Mọi đóng góp về dữ liệu CTĐT, sửa lỗi giao diện hoặc đề xuất tính năng đều được hoan nghênh!

1. **Fork** repository này
2. Tạo branch tính năng: `git checkout -b feat/ten-tinh-nang`
3. Commit thay đổi: `git commit -m "feat: mô tả ngắn gọn"`
4. Push lên fork của bạn: `git push origin feat/ten-tinh-nang`
5. Mở **Pull Request** mô tả chi tiết thay đổi

### Người đóng góp

<a href="https://github.com/khanhnguyen140708/uitroadmap/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=khanhnguyen140708/uitroadmap" alt="Contributors" />
</a>

<table>
  <tr>
    <td align="center" width="110">
      <a href="https://github.com/khanhnguyen1407" target="_blank">
        <img src="https://github.com/khanhnguyen1407.png?size=120" width="60" height="60" alt="khanhnguyen1407" /><br />
        <sub><b>@khanhnguyen1407</b></sub>
      </a>
    </td>
  </tr>
</table>

---

## Ghi nhận & Tham khảo (Credits)

<table>
  <tr>
    <td align="center" width="90">
      <a href="https://github.com/loia5tqd001" target="_blank">
        <img src="https://github.com/loia5tqd001.png?size=120" width="60" height="60" alt="loia5tqd001" /><br />
        <sub><b>@loia5tqd001</b></sub>
      </a>
    </td>
    <td>
      Tính năng <strong>Xếp TKB (<code>tkb.html</code>)</strong> lấy ý tưởng, cấu trúc dữ liệu lớp học và logic kiểm tra trùng lịch từ dự án
      <a href="https://github.com/loia5tqd001/Dang-Ky-Hoc-Phan-UIT"><strong>Tool Đăng Ký Học Phần UIT (<code>Dang-Ky-Hoc-Phan-UIT</code>)</strong></a>
      (<a href="https://dkhp-uit.vercel.app">dkhp-uit.vercel.app</a>) của cựu sinh viên UIT.
    </td>
  </tr>
</table>

---

## Thống kê repository

<div align="center">

<a href="https://www.star-history.com/#khanhnguyen140708/uitroadmap&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=khanhnguyen140708/uitroadmap&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=khanhnguyen140708/uitroadmap&type=Date" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=khanhnguyen140708/uitroadmap&type=Date" width="85%" />
  </picture>
</a>

</div>

---

## Giấy phép

Phân phối theo giấy phép **MIT** — xem chi tiết tại file [LICENSE](LICENSE).

<div align="center">
  <sub>Nếu dự án giúp ích cho việc đăng ký học phần của bạn, hãy tặng một ⭐ trên GitHub!</sub>
</div>
