# 许可

主题代码采用 **MIT**，根 [LICENSE](../LICENSE) 保持标准许可全文，以便 GitHub 识别。

内置字体保留自己的许可，不会因主题使用 MIT 而变成 MIT。独立许可文件及适用范围如下：

| 组件 / Component | 许可 / License | 全文 / Full text |
| --- | --- | --- |
| Stalux 主题代码 | MIT | [LICENSE-MIT.txt](../LICENSES/LICENSE-MIT.txt) |
| LXGW WenKai | OFL-1.1，含保留名称与网页字体额外许可 | [LXGW-WenKai-OFL.txt](../public/fonts/LXGW-WenKai-OFL.txt) |
| Google Sans Code | OFL-1.1 | [Google-Sans-Code-OFL.txt](../public/fonts/Google-Sans-Code-OFL.txt) |
| Stalux Math Aux（由 KaTeX OFL 字体数据重建） | OFL-1.1，独立名称 | [StaluxMathAux-OFL.txt](../public/fonts/StaluxMathAux-OFL.txt) |
| Latin Modern Math | GUST Font License / LPPL-1.3c | [LICENSE-GUST.txt](../LICENSES/LICENSE-GUST.txt) |
| LPPL 1.3c 完整正文 | LPPL-1.3c | [LICENSE-LPPL-1.3c.txt](../LICENSES/LICENSE-LPPL-1.3c.txt) |
| OFL 1.1 标准正文 | OFL-1.1 | [LICENSE-OFL-1.1.txt](../LICENSES/LICENSE-OFL-1.1.txt) |
| 字体版权、保留名称与修改声明汇总 | 按各字体原许可 | [LICENSE-FONT-NOTICES.txt](../LICENSES/LICENSE-FONT-NOTICES.txt) |

`LICENSES/` 和 `public/fonts/` 许可全文随 npm 包分发；构建时字体声明同步到消费项目 `public/fonts/`，使线上 WOFF2 文件与许可一并可访问。

原生分片依赖的独立声明见 [cjk-font-split-native LICENSES](https://github.com/xingwangzhe/cjk-font-split-native#licenses-与许可范围) 及其 npm 包内 `THIRD_PARTY_LICENSES.txt`。

> GitHub 主许可显示用于识别主题代码；字体与其他第三方组件必须按上表分别判断。文章内容的许可以文章 frontmatter 的 `cc` 为准，默认 CC-BY-NC-SA-4.0。

站点配置入口见[配置说明](CONFIGURATION.md)。
