# SUNUM REHBERİ (Canlı Demo + Muhtemel Sorular)

Senaryonuz:
**Bozma (Server):** Character Substitution, Multiple Bit Flips, Burst Error (+ No Error)
**Tespit (Client 1 + Client 2):** Parity Bit, CRC-16, Internet Checksum

---

## 0. Sunumdan ÖNCE (bir kez)

1. **Python kurulu mu?** CMD'yi açıp `python --version` yazın (3.8 veya üstü olmalı). Hiçbir kütüphane kurmaya gerek yok.
2. **Wireshark kurulu mu?** Kurulumda **Npcap** seçeneği ve **"Support loopback traffic"** işaretli olmalı. Yoksa "Adapter for loopback traffic capture" arayüzü listede görünmez.
3. Bir kez deneme yapın: `BASLAT_DEMO.bat` dosyasına çift tıklayın, 3 pencere açılmalı.
4. Raporun kapağındaki **grup numarası, isimler, öğrenci numaraları ve hoca adı** alanlarını doldurun.
5. *(Tavsiye)* Kendi bilgisayarınızda Wireshark'la bir kayıt alıp `.pcapng` olarak kaydedin. Handshake ve payload ekranlarının **Wireshark arayüzünden** görüntüsünü alıp rapordaki tshark görsellerinin yanına ya da yerine koyabilirsiniz. Rapordaki kayıt ve görseller gerçek bir çalıştırmadan alındı, ama Wireshark'ın komut satırı sürümü olan tshark ile.

---

## 1. Canlı Demo Adımları (yaklaşık 10 dakika)

| # | Ne yapıyorsunuz | Ne söylüyorsunuz |
|---|---|---|
| 1 | Wireshark'ı açın, **Adapter for loopback traffic capture** arayüzünü seçin ve yakalamayı başlatın. Filtre: `tcp.port == 5005 \|\| tcp.port == 5006` | "Üç program aynı bilgisayarda çalıştığı için loopback arayüzünü dinliyoruz." |
| 2 | `BASLAT_DEMO.bat` dosyasını çalıştırın (ya da sırayla Server, Client 2, Client 1'i başlatın). | "Önce Server dinlemeye başlıyor, sonra Client 2 ve Client 1 ona bağlanıyor. Yani iki ayrı TCP bağlantısı var." |
| 3 | Wireshark'ta ilk 6 paketi gösterin: **SYN, SYN-ACK, ACK** iki kez. | "Her bağlantı 3'lü el sıkışmayla kuruluyor. İstemci SYN ile kendi başlangıç sıra numarasını gönderiyor. Server SYN-ACK ile kendi numarasını gönderip istemcinin numarası+1'i onaylıyor. İstemci de ACK ile bağlantıyı tamamlıyor." |
| 4 | Client 1'de **1** (rastgele veri) seçin. Server'da **0** (No Error) seçin. | "İlk test bozulmasız. Client 2'de üç yöntem de **DATA OK** demeli. Bu, algoritmaların iki tarafta da doğru çalıştığını gösteriyor." |
| 5 | Wireshark'ta `tcp.len > 0` filtresiyle paketi seçin, alttaki **TCP payload**'ı gösterin. | "Sensör verisi ve üç kontrol değeri payload'ın içinde düz metin olarak görünüyor. Baştaki 4 bayt mesajın uzunluğu, yani framing." |
| 6 | Client 1'de **3** (aynı veriyi tekrar gönder) seçin. Server'da **1** (Character Substitution) seçin. | "Bir karakter değişti, Server bunu logluyor. Kontrol bilgisine dokunmuyoruz." |
| 7 | Wireshark'ta Client 1'den Server'a giden (port 5005) ve Server'dan Client 2'ye giden (port 5006) iki paketi yan yana açın. | "Değişiklik sadece payload'daki DATA alanında. TCP header normal. Server'ın TCP katmanı bozuk veri için de geçerli bir checksum hesaplıyor, bu yüzden TCP hatayı göremiyor. Biz uygulama katmanında yakalıyoruz." |
| 8 | Client 1'de **3**, Server'da **2** (Multiple Bit Flips) seçin. | Çift sayıda bit değişirse: "Parity bunu kaçırdı, çünkü 1'lerin sayısı yine çift kaldı. CRC ve Checksum yakaladı." Bunu kesin göstermek için Server'ı `python server_gateway.py --flips 2` ile başlatın. |
| 9 | Client 1'de **3**, Server'da **3** (Burst Error) seçin. | "Ardışık bir bit bloğu bozuldu. CRC-16, 16 bit ve daha kısa her burst'ü garanti olarak yakalar." |
| 10 | Wireshark'ta bir veri paketinin TCP header'ını açın. | Source/Destination Port, Seq/Ack numarası, Flags (PSH, ACK), Header Length (32), Payload Length (82). "Karşı taraf Ack = Seq + Len ile bir sonraki baytı bekliyor. TCP'nin güvenilirliği bu onay mekanizmasından geliyor." |
| 11 | Client 1'de **4** (Quit). Sonra Wireshark'ta **FIN** paketlerini gösterin ve kaydı **File, Save As** ile `.pcapng` olarak saklayın. | "Bağlantı FIN / FIN / ACK ile kapanıyor." |

> İpucu: Raporla birebir aynı sonuçları göstermek isterseniz Server'ı şöyle başlatın:
> `python server_gateway.py --mode cycle --flips 2 --burst-len 12 --seed 6`
> Ardından Client 1'de **2** seçip `TEMP=28.5;HUM=65;AIR=42;PRES=1013.2` girin ve sonra 3 kez **3** seçin.
> Server sırayla No Error, Substitution ('2'→'6'), 2-bit flip (Parity kaçırır) ve 12-bit burst uygular.

---

## 2. Sonuçların Özeti (ezberleyin)

| Bozma | Parity | CRC-16 | Internet Checksum |
|---|---|---|---|
| No Error | OK | OK | OK |
| Character Substitution | yaklaşık %50 (değişen bit sayısı tekse yakalar) | %100 | %100 |
| Multiple Bit Flips, 2 veya 4 bit | **%0 (hiç yakalamaz)** | %100 | yaklaşık %97,6 |
| Multiple Bit Flips, 3 bit | %100 | %100 | yaklaşık %99,7 |
| Burst Error | yaklaşık %50 | %100 | %100 |

Sıralama: **CRC-16 > Internet Checksum >> Parity**

---

## 3. Hocanın Sorabileceği Sorular ve Cevapları

**S: Parity neden çift sayıda bit hatasını yakalayamıyor?**
C: Parity yalnızca 1'lerin sayısının tek mi çift mi olduğuna bakar. İki bit değişince ya ikisi birden 1 olur ya ikisi birden 0 olur ya da biri 1 olurken diğeri 0 olur. Her durumda 1'lerin sayısı 0 ya da ±2 değişir, yani tek/çift durumu aynı kalır.

**S: CRC nasıl hesaplanıyor?**
C: Veri bir polinom gibi düşünülür ve sonuna 16 tane 0 eklenir. Bu, üreteç polinomu G(x) = x¹⁶ + x¹² + x⁵ + 1 (0x1021) ile mod-2 aritmetiğiyle (XOR, eldesiz) bölünür. Kalan, CRC'dir. Kodda bu işlem bir kaydırmalı yazmaçla yapılıyor: en soldaki bit 1 ise sola kaydırıp 0x1021 ile XOR'luyoruz, 0 ise sadece kaydırıyoruz. Başlangıç değeri 0xFFFF. Doğruluğunu "123456789" için standart sonuç olan 0x29B1 ile test ettik.

**S: CRC hangi hataları garanti olarak yakalar?**
C: Tek bitlik hataları, tek sayıda bitlik hataları (üreteçte x+1 çarpanı olduğu için), çift bitlik hataları ve uzunluğu 16 bit veya daha az olan tüm burst'leri. Daha uzun burst'leri de yaklaşık 1 − 2⁻¹⁶ (%99,998) olasılıkla yakalar.

**S: Internet Checksum nasıl hesaplanıyor?**
C: Veri 16 bitlik kelimelere bölünür (uzunluk tekse sona 0x00 eklenir). Kelimeler toplanır ve 16. bitten taşan elde tekrar en sağa eklenir (end-around carry). Toplamın 1'e tümleyeni (tüm bitlerin tersi) checksum olur. Alıcıda veri kelimeleri ile checksum'ın toplamı 0xFFFF çıkmalıdır.

**S: Internet Checksum neden bazı 2 bitlik hataları kaçırıyor?**
C: İki farklı 16 bitlik kelimenin aynı bit konumunda biri 0'dan 1'e, diğeri 1'den 0'a dönerse toplam değişmez. Toplama işlemi sıradan bağımsız olduğu için kelimelerin yer değiştirmesini de fark edemez.

**S: TCP'nin kendi checksum'ı var. Neden bozulmayı o yakalamadı?**
C: Bozulma Server'ın uygulama katmanında, veri TCP'ye verilmeden önce yapılıyor. Server'ın TCP katmanı bozuk veri için yeni ve geçerli bir checksum hesaplıyor. TCP checksum'ı yalnızca iki TCP ucu arasındaki tek bir bağlantıyı korur, aradaki bir cihazın içinde oluşan bozulmayı göremez. Bu yüzden uçtan uca, uygulama seviyesinde hata tespiti gerekiyor.

**S: Wireshark'ta bozulma TCP header'da mı görünüyor?**
C: Hayır. Sadece TCP payload içindeki DATA alanı farklı. İki paketin port, sıra numarası ve checksum değerlerinin farklı olmasının sebebi bozulma değil, bu paketlerin iki ayrı TCP bağlantısına ait olması.

**S: Framing için neden '\n' yerine uzunluk ön eki kullandınız?**
C: TCP bir bayt akışıdır ve mesaj sınırlarını korumaz. Bit flip ve burst hataları DATA'nın içinde 0x0A ('\n') ya da '|' baytı oluşturabilir. Bu durumda '\n' ile ayırma bozulurdu. 4 baytlık uzunluk ön ekiyle alıcı her zaman tam olarak bir mesaj okur.

**S: Seq ve Ack numaraları nasıl ilerliyor?**
C: Her veri paketi 82 bayt taşıyor. Seq değerleri 1, 83, 165, 247 şeklinde, karşı tarafın Ack değerleri ise 83, 165, 247, 329 şeklinde ilerliyor. Ack, beklenen bir sonraki baytın numarasıdır (Seq + Len). Wireshark göreli numara gösterir, gerçek (raw) numaralar rastgele bir başlangıç değerinden (ISN) başlar.

**S: PSH bayrağı ne demek?**
C: "Bu veriyi beklemeden hemen uygulamaya ilet" anlamına gelir. Uygulama `send` ile veri yazdığında işletim sistemi bu bayrağı koyar.

**S: Header Length neden 32 bayt, SYN paketlerinde neden 40 bayt?**
C: Sabit TCP header'ı 20 bayttır. Veri paketlerinde buna 12 baytlık Timestamps seçeneği (NOP, NOP, TS) eklenir. SYN paketlerinde ise MSS, SACK, Timestamps ve Window Scale seçenekleri olduğu için header 40 bayt olur.

**S: Neden 5000 portunu kullanmadınız?**
C: Wireshark 5000 portunu "IPA" protokolüne atıyor ve paketlerimizi "Malformed Packet" olarak gösteriyordu. Bu yüzden 5005 ve 5006 portlarını kullandık.

**S: Hangi yöntem IoT için en uygun?**
C: CRC-16 (ya da CRC-32). Mesaj başına sadece 2 (ya da 4) bayt ek yük getiriyor, burst hatalarına karşı en güçlü yöntem ve donanımda kolayca uygulanabiliyor. Parity yalnızca tek bit hatalarının baskın olduğu durumlarda işe yarar.

**S: Programlar farklı bilgisayarlarda çalışabilir mi?**
C: Evet. Server `0.0.0.0` adresini dinliyor. İstemciler `--host <server IP>` ile bağlanabilir. Bu durumda Wireshark'ta Wi-Fi ya da Ethernet arayüzü seçilmeli.

---

## 4. Kim Neyi Anlatsın? (öneri, 3 kişilik grup için)

* **1. kişi:** Mimari, socket kodu, framing, 3'lü el sıkışma
* **2. kişi:** Bozma yöntemleri ve Wireshark'ta payload karşılaştırması (header değil, payload bozuluyor)
* **3. kişi:** Parity, CRC ve Checksum hesapları, sonuç tablosu, yorumlar

Hoca soruları **herkese** soracak. Herkes en azından bölüm 3'teki cevapları bilsin.
