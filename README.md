# Digital Twin Demo（虛構資料）

> **資料是虛構的。** 這不是研究結果，也不是淹水預報或避難指引。

**直接打開：https://tcchieh.github.io/mataian-twin-demo/** （電腦、手機都可以；需要支援 WebGL2 的瀏覽器）

在瀏覽器裡看 3D 地形、道路、水的擴散，以及一群隨機產生的人走向集合點。可以拉動滑桿改變人數、出發時間和水擴散的快慢，也可以切換馬太鞍溪上的橋能不能通行（預設封閉；封閉時，要過橋的人改去同一岸的集合點）。

*A 3D digital-twin demo with real public terrain and roads, and entirely made-up people and water. Not research results, a flood forecast or evacuation advice.*

## 哪些是真的、哪些是虛構的

| 內容 | 來源 |
|---|---|
| 地形 | 公開的 Terrain Tiles |
| 道路、建物、河道、地名 | OpenStreetMap |
| 人的位置、出發時間、目的地 | **虛構**：瀏覽器用亂數即時產生，沒有用任何觀測資料校正 |
| 水的範圍和先後順序 | **虛構**：只依地形從河道往外擴散，沒有水量、流速，也沒有對照任何淹水紀錄 |
| 時間（12:00 起） | **虛構**：和真實事件的時間無關 |
| 集合點 A–D | **虛構**：取道路網靠近畫面四個角落的點，和真實避難所無關 |

## 在自己的電腦打開

```
python -m http.server 8000 --directory docs
```

再用瀏覽器開 `http://localhost:8000`。網頁所需的檔案都在 `docs/`，不會連到其他網站。

## 放上 GitHub Pages

Settings → Pages → Source 選 *Deploy from a branch*，資料夾選 `/docs`。

## 修改與檢查

- `python tools/build.py`：從 `source/` 重新產生 `docs/data/`（需要 numpy、pillow）。
- `python tools/check_public.py`：每次上傳前執行；有清單以外的檔案、金鑰、電子郵件、本機路徑就會失敗。GitHub 也會在每次上傳後自動再跑一次，但那時檔案已經公開，所以請務必先在自己的電腦執行。

## 授權

- 地圖資料 © OpenStreetMap contributors，採 [ODbL](https://opendatacommons.org/licenses/odbl/)；`source/osm_*.json` 和 `docs/data/map.json` 同樣適用。
- 高程：[Terrain Tiles 的來源標示](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)。
- deck.gl：MIT，見 `docs/vendor/deck.gl-LICENSE.txt`。
