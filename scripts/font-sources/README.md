# Math auxiliary font sources

KaTeX/katex-fonts commit `56e79c93c88c9054b017cc92e496b383e0bf82d7`. Font data uses OFL 1.1, as stated explicitly in font name IDs 13 and 14. Reserved names: KaTeX_Main and KaTeX_Script. Repository MIT does not replace font-specific terms.

Run `python3 scripts/build-math-font.py` with fonttools[woff] installed. The script resolves paths from its own location. No network or FontCreator is used during regeneration.

- KaTeX_Main-Regular.ttf: SHA256 `eab76eab40c7dd342bc38c05d008b96a3a603f6c0bf635701ed1c6b2f0c12fcd`
- KaTeX_Script-Regular.ttf: SHA256 `cc796f5fea153a7134e5050fad1bcccadee89d52ace60d498f6fc1f1e069032e`

站点配置入口见[配置说明](../../docs/CONFIGURATION.md)。
