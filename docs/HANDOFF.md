# 交接紀錄：`probability-lab`（機率實驗室）

## 1. 目前版本與狀態
- **版本**：`v001`
- **發布狀態**：**待 GH 發布員**（已通過全套機械硬防線與獨立評審團 2.1 增量複驗 **95 / 100（0 P0 / 0 P1 / 0 P2）**，完成本機乾淨 `git commit`、Local `catalog.mjs` 登記、`R223` `knowledge-links` 宣告與 `audit.mjs` 建檔，依單線解耦規範不自行執行 `gh repo create`）。
- **公開清單 1 行介紹草稿**：以 Web Crypto 模擬硬幣二項分布、多骰點數和、高爾頓釘板與 Box–Muller 標準常態分布，即時疊合實測直方圖與精確理論曲線的離線實驗室。

## 2. 品質閘門與評審團 2.1 驗收實證
- **R219 測試範圍矩陣**：[tools/test-profile.json](../tools/test-profile.json)（`general` 雙端主力，21 項全確認）
- **產品故事與公開證據**：[docs/PRODUCT-STORY.md](PRODUCT-STORY.md)、[docs/KNOWLEDGE.md](KNOWLEDGE.md)
- **自動化硬防線**：
  - `node --test tools/verify.mjs tools/prob.test.mjs`：**24 / 24 PASS**
  - `node tools/state-test.mjs`：**PASS**（四大分布機率守恆與 50,000 次試驗大數法則收斂不變量驗證）
  - `node ../webapp-kit/tools/stability-lint.mjs . --strict`：**0 error, 0 warning**
  - `node ../webapp-kit/tools/stability-smoke.mjs .`：**8 / 8 gates PASS**
  - 隔離 Chromium 多視窗實拍（`1280×800`、`390×844`、`844×390`、`740×360`、`?lang=ar` RTL、`?lang=de`、`offline.html` `file://`）：**全數通過**
- **獨立評審團 2.1（Jury 2.1）審查歷程**：
  - 初審（`5eb10694`）：88 / 100 → 修復 `PROB-01`（動態 `1:1` CSS 像素對應 `viewBox` 與自適應刻度跨距，橫向與窄螢幕座標字穩定 `≥ 10px` 並填滿圖表全寬）、`PROB-02`（`n=0` 與 `n=1` 誠實回報 `null`/`—` 並禁用零樣本匯出）、`PROB-03`（離線授權 `<pre>` 自動折行、無效參數態隱藏空圖例與表頭、單選籤 `Space` 快捷相容）。
  - 獨立增量複驗（`6ae149f3`）：**95 / 100（0 P0 / 0 P1 / 0 P2，准予放行出廠）**（並順手採納 `P3` 未選取單選籤保留原生 `Space` 切換）。

## 3. 下一步（交由常駐 GH 發布員）
1. 建立遠端儲存庫 `probability-lab` 並推送 `main`、啟用 GitHub Pages。
2. 執行線上 `pages-smoke` 並投遞 `directory-queue` 上架公開清單。
