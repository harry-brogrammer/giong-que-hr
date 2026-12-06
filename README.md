# Giọng Quê HR

Nền tảng bản địa hoá tin xấu cho phòng Nhân sự. Viết lại email cho nghỉ việc theo giọng quê của nhân viên, kèm voice note đọc sẵn.

![build](https://img.shields.io/badge/build-passing-brightgreen) ![thông cảm](https://img.shields.io/badge/m%E1%BB%A9c%20th%C3%B4ng%20c%E1%BA%A3m-84%25%20(t%E1%BB%B1%20ch%E1%BA%A5m)-brightgreen) ![miền hỗ trợ](https://img.shields.io/badge/mi%E1%BB%81n%20h%E1%BB%97%20tr%E1%BB%A3-Trung-F2B705) ![backend](https://img.shields.io/badge/backend-kh%C3%B4ng%20c%C3%B3-blue) ![lỗi #001](https://img.shields.io/badge/l%E1%BB%97i%20%23001-kh%C3%B4ng%20s%E1%BB%ADa-red)

**Môi trường production:** https://taolaolab.com/giong-que-hr/ (hoạt động 24/7, cao điểm 17:00 thứ Sáu)

## Tổng quan

Mỗi năm, hàng nghìn email cho nghỉ việc vẫn được gửi bằng giọng phổ thông. Nhân viên đọc tin xấu bằng một giọng xa lạ, và cảm thấy mình bị đối xử xa lạ.

Giọng Quê HR giải quyết vấn đề đó. Phòng Nhân sự soạn email như bình thường; hệ thống viết lại từng dòng sang giọng quê của nhân viên, đính kèm voice note, và lên lịch gửi vào 17:00 thứ Sáu.

Hiện hỗ trợ **miền Trung** và **Phú Yên**¹. Giọng Phú Yên được thêm theo yêu cầu của khách hàng `_labien` trên Threads.

¹ Từ 1/7/2025 Phú Yên thuộc tỉnh Đắk Lắk. Giọng không sáp nhập theo.

| Phổ thông | Giọng Quê HR |
|---|---|
| Em không làm gì sai cả, chỉ là công ty đã có AI làm việc này rồi. | Em không làm **chi** sai cả, chỉ là công ty đã có AI làm việc **ni** rồi. |
| Không có gì đâu, em đừng lo. | **Nỏ** có **chi** **mô**, em đừng lo. |
| Thân,<br>Phòng Nhân sự | **Xía,**<br>Phòng Nhân sự |
| Em không làm gì sai cả, chỉ là công ty đã có AI làm việc này rồi. | Em **hông** làm gì sai cả, chỉ là công ty đã có AI làm việc này **rầu**. (Phú Yên) |
| Mọi người về quê ăn Tết vui vẻ, đừng nghĩ gì nhiều nhé. | Mọi **ngừ** **dìa** **quơ** ăn Tết vui vẻ, đừng nghĩ gì nhiều **nghen**. (Phú Yên) |

**Sứ mệnh:** không nhân viên nào phải nghe tin xấu bằng một giọng xa lạ.

## Chỉ số chính

| Chỉ số | Giá trị |
|---|---|
| Câu tiếng miền Trung dùng để huấn luyện | 7.197 |
| Kích thước model | 28 MB |
| Số server | 0 |
| Mức thông cảm dự kiến | 84%¹ |
| Khả năng khiếu nại | 6%¹ |
| Miền được hỗ trợ | 1/3 |
| Tỉnh được hỗ trợ riêng | 1/63 tỉnh cũ, 0/34 tỉnh mới |
| Câu Phú Yên dùng để huấn luyện (phần chữ) | 245, cùng Bình Định, dán nhãn miền Nam (xem ADR-004) |
| Câu "xứ Nẫu" dùng để chấm điểm (phần chữ) | 45, model chưa từng thấy (chrF++ 81,6; 13 câu test: 84,5) |
| Dữ liệu huấn luyện giọng đọc Phú Yên v2 | 4,10 giờ (2.249 đoạn, 566 người nói Xứ Nẫu) → tinh chỉnh 2,03 giờ thuần 48 kHz cân bằng 50/50 Nam–Nữ |
| Giọng đọc Phú Yên hỗ trợ | 4 giọng 48 kHz (`PhuYen_Nam`, `PhuYen_Nu`, `PhuYen_Nam_2`, `PhuYen_Nu_2`) |
| Voice note Phú Yên (49 câu × 4 giọng, đo bằng STT Phú Yên) | WER chuẩn hóa 13,5%–16,4% (bản clone cũ: 19,9%); Hybrid Dialect Judge `P(XuNau)` 0,968–0,997 (bản cũ: 0,128) |
| Lỗi đã biết | 11 (6 miền Trung, 5 Phú Yên) |
| Lỗi đã sửa | 1² |

¹ Do phòng Nhân sự tự chấm. Chưa có khảo sát nào.
² Lỗi trình duyệt nhớ danh sách voice note cũ. Không ai từng thấy lỗi này.

## Kiến trúc hệ thống

| Thành phần | Công nghệ | Ghi chú |
|---|---|---|
| Chuyển giọng | Model seq2seq 21 triệu tham số, ONNX int8 | Chạy ngay trên trình duyệt. Nội dung email không rời khỏi máy phòng Nhân sự |
| Runtime | ONNX Runtime Web (WASM) | |
| Giọng Phú Yên (phần chữ) | Model miền Nam (cùng file) + `phuyen.js` | 23 phép thay từ và 1 quy tắc biến âm, mỗi quy tắc ghi nguồn. Đã đo đối chiếu với bộ quy tắc ngữ cảnh `style_to_phuyen` (74,0 chrF++ trên 45 câu held-out vs 81,6 của bản hiện tại) nên giữ nguyên (ADR-007) |
| Voice note miền Trung | Giọng Quang Sơn (VieNeu-TTS) | Đọc sẵn cho 9 email mẫu (`audio/`) |
| Voice note Phú Yên | **VieNeu-TTS-v3-Turbo v2 48 kHz** (LoRA 2 giai đoạn cân bằng 50/50 Nam–Nữ, `xunau_safe` G2P) | 4 giọng Nam/Nữ đọc sẵn cho 49 câu mẫu (`audio-phuyen-v2/`, `audio-phuyen-v2.json`). Bản clone cũ giữ nguyên tại `audio-phuyen/` để đối chiếu (ADR-007) |
| Backend | Không có | Không có server thì không có gì để sập |
| Lên lịch gửi | Hằng số `17:00 thứ Sáu` | Không cấu hình được |
| Chỉ số thông cảm | Công thức nội bộ | Tỉ lệ thuận với số chữ đã đổi |

## Quyết định thiết kế

### ADR-001: Giữ nguyên "Xía,"

**Bối cảnh.** Trong giai đoạn thử nghiệm, model dịch lời chào cuối thư "Thân," thành "Xía,".

**Quyết định.** Đã có một commit sửa lỗi. Commit đó đã được revert.

**Hệ quả.** Phòng Nhân sự đánh giá "Xía," phù hợp với nội dung email hơn bản gốc.

### ADR-002: Chỉ hỗ trợ miền Trung

**Bối cảnh.** Dữ liệu huấn luyện có 7.197 câu miền Trung, 2.915 câu miền Nam và 758 câu miền Bắc.

**Quyết định.** Ra mắt với miền Trung. Miền Bắc và miền Nam thuộc gói Enterprise.

**Hệ quả.** Nhân viên quê miền Bắc và miền Nam tiếp tục nhận tin xấu bằng giọng phổ thông, như trước.

### ADR-003: Không xây dựng backend

**Bối cảnh.** Backend cần được vận hành, giám sát và trả tiền.

**Quyết định.** Chạy toàn bộ trên trình duyệt của người dùng.

**Hệ quả.** Chi phí hạ tầng: 0 đồng. Chi phí điện: do người dùng chịu.

### ADR-004: Giọng Phú Yên chạy bằng model miền Nam

**Bối cảnh.** Phú Yên nằm ở miền Trung. Trong dữ liệu huấn luyện, 290 câu của người Bình Định, Phú Yên ("xứ Nẫu") được dán nhãn miền Nam. Model miền Trung của chúng tôi học chủ yếu giọng Nghệ Tĩnh, Huế, Quảng: viết "răng", "rứa", "mô", là những chữ người Phú Yên không nói.

**Quyết định.** Dùng model miền Nam, rồi chạy thêm `phuyen.js`: đổi "rồi" thành "rầu", "thôi" thành "thâu", "về" thành "dìa", "người ta" thành "nẫu". Không huấn luyện model mới.

**Hệ quả.** Trên 45 câu "xứ Nẫu" model chưa từng thấy, độ giống câu thật (chrF++) là 81,6, so với 55,5 nếu gửi bằng giọng miền Trung. Theo địa lý, Phú Yên thuộc gói miễn phí. Theo dữ liệu, Phú Yên thuộc gói Enterprise. Phòng Nhân sự chọn địa lý.

### ADR-005: Không viết "Tớt"

**Bối cảnh.** Một bài báo khoa học về tiếng Phú Yên ghi nhận "ê" được đọc gần thành "ơ" và "ă" gần thành "e": "Tết" nghe như "Tớt", "năm" nghe như "nem". Bản đầu tiên viết đúng như vậy: "thưởng Tớt nem nay hông có đâu."

**Quyết định.** Gỡ. Trong 290 câu bình luận thật, 0/25 người viết "Tớt", 0/11 người viết "nem". Người Phú Yên đọc như vậy, nhưng không viết như vậy.

**Hệ quả.** Thưởng Tết vẫn viết là thưởng Tết. Thưởng vẫn không có.

### ADR-006: Viết "Tết", đọc "Tớc"

**Bối cảnh.** Sau ADR-005, chữ viết đã đúng kiểu Phú Yên. Nhưng bộ đọc của VieNeu đổi chữ ra âm theo giọng Bắc, nên giọng Phú Yên được clone vẫn bị bắt đọc "Tết" như người Hà Nội. Người nghe đánh giá: gượng.

**Quyết định.** Chữ hiển thị giữ nguyên. Riêng phần máy đọc được đổi sang âm Phú Yên: ngã đọc như hỏi, "-n" thành "-ng", "-t" thành "-c", "anh" thành "an", "ê" thành "ơ", "ă" thành "e" (theo đúng bài báo đã gỡ ở ADR-005). Mỗi câu đọc 3 lần, giữ lần rõ nhất.

**Hệ quả.** Thưởng Tết viết là "Tết", đọc là "Tớc". Thưởng vẫn không có, đọc kiểu nào cũng vậy.

### ADR-007: Thay giọng clone 7 giây bằng model TTS Phú Yên fine-tune 48 kHz (4 giọng Nam, Nữ)

**Bối cảnh.** Bản clone từ 7 giây + đổi âm cưỡng bức (ADR-006) chỉ có 1 giọng, còn méo tiếng ở câu ngắn (44/49 câu đạt Audio QC, WER chuẩn hóa 19,9%, Hybrid Dialect Judge `P(XuNau)` = 0,128). Khi có model `VieNeu-TTS-v3-Turbo` v2 fine-tune riêng trên 4,10 giờ Xứ Nẫu (2 giai đoạn, cân bằng 50/50 Nam–Nữ, 48 kHz), ta có thể để chính trọng số âm học học ngữ điệu Phú Yên thay vì ép đổi toàn bộ nguyên âm ở bước G2P.

**Quyết định.**
1. **Giọng đọc:** Thay bộ phát trên web sang 4 giọng Phú Yên từ model v2 (`PhuYen_Nam`, `PhuYen_Nu`, `PhuYen_Nam_2`, `PhuYen_Nu_2`), dùng `xunau_safe` G2P (chỉ vá thanh ngã `5→4` trên từ địa phương như `dẫy`, `lẫu` — chạm đúng 6/49 câu web, 43 câu còn lại giữ nguyên IPA gốc để tránh đổi âm hai lần). Lưu riêng tại `audio-phuyen-v2/` + `audio-phuyen-v2.json`, không ghi đè bản clone cũ ở `audio-phuyen/`. Những câu vấp ở lần đọc đầu (40/196 clip) được đọc thêm 2 seed để chọn bản rõ nhất bằng STT Phú Yên.
2. **Phần chữ:** Giữ nguyên `model miền Nam (ONNX) + phuyen.js` trên trình duyệt (0 server, ADR-003). Đã chấm đối chiếu trên cùng tập ViDia2Std Xứ Nẫu: bộ quy tắc `style_to_phuyen (natural)` đạt 76,14 chrF++ (13 câu test) / 74,04 (45 câu held-out), thấp hơn bản hiện tại (84,50 / 81,62); ghép `model miền Nam + style_to_phuyen` đạt 83,36 / 81,45 vẫn không vượt bản cũ.

**Hệ quả.** Trên toàn bộ 49 câu email mẫu, cả 4 giọng đều đạt 49/49 Audio QC, WER chuẩn hóa giảm từ 19,9% xuống 13,5%–16,4% (trung bình 15,0%), Hybrid Dialect Judge `P(XuNau)` tăng từ 0,128 (10,2%) lên 0,968–0,997 (98%–100%). Nhân viên quê Phú Yên giờ có thể chọn bị cho nghỉ việc bằng giọng Nam hay giọng Nữ. Tin xấu vẫn không đổi.

**Lưu ý pháp lý trước khi đưa lên production.** Model v2 được fine-tune trên `ViMD_Dataset` (**CC BY-NC-ND 4.0**, cấm phân phối bản phái sinh) và 4 vector giọng mẫu trích từ 4 người thật phát sóng trên Đài PT-TH Phú Yên trong tập `ViMD` (chưa có xác nhận đồng ý riêng cho việc công khai mô phỏng giọng). Do đó nhánh này chỉ giữ thử nghiệm nội bộ, chưa merge lên `main`.

#### Bảng đối chiếu voice note Phú Yên (49 câu email mẫu, giải mã cùng chuẩn M4A 48 kHz)

| Bộ voice note | Audio QC | F0 trung vị | STT WER (nguyên văn) | STT CER (nguyên văn) | STT WER (chuẩn hóa) | STT CER (chuẩn hóa) | Hybrid `P(XuNau)` | Acoustic `P(XuNau)` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Bản clone cũ (`audio-phuyen/`, 3 takes) | 44/49 | 276,0 Hz | 25,6% | 14,5% | 19,9% | 12,2% | 0,1276 (10,2%) | 0,0819 (8,2%) |
| **VieNeu v2 · `PhuYen_Nam`** | **49/49** | 121,9 Hz | 21,8% | 12,3% | 15,8% | 9,9% | 0,9883 (100,0%) | 0,9002 (91,8%) |
| **VieNeu v2 · `PhuYen_Nu`** | **49/49** | 248,2 Hz | **19,7%** | **10,1%** | **13,5%** | **8,0%** | **0,9970 (100,0%)** | 0,9056 (91,8%) |
| **VieNeu v2 · `PhuYen_Nam_2`** | **49/49** | 148,5 Hz | 20,1% | 11,1% | 14,3% | 9,4% | 0,9683 (98,0%) | 0,9225 (91,8%) |
| **VieNeu v2 · `PhuYen_Nu_2`** | **49/49** | 290,8 Hz | 22,9% | 12,2% | 16,4% | 9,9% | 0,9911 (100,0%) | **0,9574 (95,9%)** |

*(Đo bằng `vinai/PhoWhisper-small` + LoRA Phú Yên và 4-class Dialect Judge CV 95,6% / 74,5%. Lưu ý: Dialect Judge được huấn luyện trên ViMD nên điểm `P(XuNau)` cần đọc kèm kết quả WER và nghe trực tiếp.)*

## Lỗi đã biết

| # | Mô tả | Trạng thái |
|---|---|---|
| 001 | "Thân," được dịch thành "Xía," | Không sửa (xem ADR-001) |
| 002 | "Trân trọng," thành "Hột trọng,"; "Trưởng nhóm" thành "Hột nhóm." | Không sửa. Trưởng nhóm đã đồng ý đổi chức danh |
| 003 | "Làm thêm giờ" thành "mần thêm dừ" (bây giờ) | Không sửa. Sát thực tế hơn bản gốc |
| 004 | "Sếp ơi, em xin nghỉ" thành "Mưa ơi, em xin nghỉ" | Đang theo dõi |
| 005 | "Phòng Kế toán" thành "Phòngế toán." | Không sửa. Phòng Kế toán đã đổi tên thành Phòng Tài chính |
| 006 | "Từ thứ Hai tuần sau" thành "Mai mốt Hai tuần sau" | Đang theo dõi. AI cũng không biết khi nào là thứ Hai |
| 007 | Phú Yên: "Quản lý trực tiếp" thành "Tráin lý trực tiếp" | Đang theo dõi. Quản lý chưa phản hồi |
| 008 | Phú Yên: "Kết quả đánh giá" thành "Kết trái đánh giá" | Không sửa. Kết quả đúng là trái đắng |
| 009 | Phú Yên: "Kết quả đánh giá" ở dòng dưới thành "kết quả quánh giá" | Đang theo dõi |
| 010 | Phú Yên: "Về chính sách thưởng Tết" thành "Dìa chính sách thưởng Tết" | Không sửa. Chính sách thưởng Tết đã về quê |
| 011 | Phú Yên: "xin lỗi" thành "xin lẫu" | Không phải lỗi. Quy tắc "ôi" thành "âu" khớp 96% câu thật, kể cả chữ "lỗi" |

## Chạy trên máy

Trang là file tĩnh, không cần cài gì:

```bash
python3 -m http.server 8000
```

Rồi mở http://localhost:8000.

## Prompt

Toàn bộ prompt dùng để xây dựng sản phẩm được công khai trong [`prompts/`](prompts/), vì minh bạch.

## Nguồn và giấy phép

Giọng Quê HR là sản phẩm châm biếm. Không dùng để gửi email cho nghỉ việc thật. Công ty, khách hàng và chỉ số trên trang là hư cấu.

| Thành phần | Nguồn | Giấy phép | Phạm vi sử dụng cho phép |
|---|---|---|---|
| Mã nguồn trang web | Repo này | **MIT** | Tự do dùng, sửa, phân phối (kể cả thương mại), giữ thông báo bản quyền |
| Runtime trên trình duyệt | [ONNX Runtime Web](https://onnxruntime.ai/) | **MIT** | Tự do dùng, phân phối, không giới hạn thương mại |
| Dữ liệu & model chuyển chữ | [ViDia2Std](https://huggingface.co/datasets/Biu3010/ViDia2Std) (AAAI 2026) | **CC BY-NC 4.0** | **Chỉ phi thương mại** (NC); được phép tạo bản phái sinh (như model `model/`), phải ghi nguồn |
| Mô hình gốc TTS & giọng Quang Sơn | [VieNeu-TTS-v3-Turbo](https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Turbo) / [VieNeu-TTS](https://github.com/pnnbao97/VieNeu-TTS) | **Apache 2.0** | Tự do dùng, fine-tune, phân phối và dùng thương mại audio sinh ra, kèm thông báo giấy phép |
| Audio codec (48 kHz) | [MOSS-Audio-Tokenizer-Nano](https://huggingface.co/OpenMOSS-Team/MOSS-Audio-Tokenizer-Nano) | **Apache 2.0** | Tự do dùng, sửa, phân phối (kể cả thương mại) |
| Dữ liệu TTS Phú Yên (Phase 1 & 2) | [ViMD_Dataset](https://huggingface.co/datasets/nguyendv02/ViMD_Dataset) (EMNLP 2024: Phú Yên, Bình Định, Khánh Hòa) | **CC BY-NC-ND 4.0** | **Phi thương mại (NC) và KHÔNG phân phối bản phái sinh (ND).** Chỉ dùng nghiên cứu/thử nghiệm nội bộ; **không được phân phối công khai** trọng số fine-tune hoặc sản phẩm phái sinh nếu không có chấp thuận khác. Ngoài ra, 4 vector giọng mẫu (`PhuYen_Nam`, `PhuYen_Nu`, `PhuYen_Nam_2`, `PhuYen_Nu_2`) trích từ 4 người thật phát sóng trên Đài PT-TH Phú Yên trong tập này (chưa có đồng ý riêng cho mô phỏng giọng) |
| Dữ liệu TTS Phú Yên (Phase 1 mining) | [doof-ferb/LSVSC](https://huggingface.co/datasets/doof-ferb/LSVSC) (600 clip Xứ Nẫu) | **CC BY 4.0** | Được dùng thương mại và tạo bản phái sinh, chỉ cần ghi nguồn |
| Model STT kiểm thử | [vinai/PhoWhisper-small](https://huggingface.co/vinai/PhoWhisper-small) (+ LoRA Phú Yên) | **BSD-3-Clause** (base) / **CC BY-NC-ND 4.0** (nếu tính dữ liệu ViMD train LoRA) | Base model dùng tự do theo BSD-3-Clause; adapter LoRA chỉ dùng kiểm thử nội bộ do ràng buộc ND của ViMD |
| Đặc trưng ngữ âm & từ vựng Phú Yên | Lê Xuân Hoàng (2016), [Sự chuyển đổi một số nguyên âm trong phương ngữ Nam Trung Bộ và hệ quả của nó](https://vjol.info.vn/index.php/pyu/article/download/52871/43585/), Tạp chí KH Trường ĐH Phú Yên số 13; [Tạp chí Công Thương](https://tapchicongthuong.vn/chuyen-chieu-thu-6--la-lung--chat--phu-yen-64928.htm) (2019); 290 câu "xứ Nẫu" trong ViDia2Std | Học thuật / tham khảo | Chi tiết từng quy tắc ghi ở đầu `phuyen.js` |
