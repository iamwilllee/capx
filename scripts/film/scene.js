window.setup = async (src, lang) => {
  const c = document.createElement("canvas");
  c.width = 1600;
  c.height = 900;
  const g = c.getContext("2d", { alpha: false });
  const logo = new Image();
  logo.src = "data:image/svg+xml;base64," + src;
  await logo.decode();
  const ink = "#25242b",
    paper = "#fffcf7",
    pink = "#ffb5d4",
    berry = "#ab315f",
    white = "#ffffff";
  const tr = (zh, en) => (lang === "zh" ? zh : en);
  const clamp = (x) => Math.max(0, Math.min(1, x));
  function box(x, y, w, h, r, col, stroke, lw = 2) {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    if (col) {
      g.fillStyle = col;
      g.fill();
    }
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = lw;
      g.stroke();
    }
  }
  const dot = (x, y, r, col) => box(x - r, y - r, 2 * r, 2 * r, r, col);
  function text(s, x, y, size, col = ink, weight = 650, align = "left") {
    g.fillStyle = col;
    g.textAlign = align;
    g.textBaseline = "middle";
    g.font =
      weight + " " + size + 'px -apple-system, "PingFang SC", sans-serif';
    g.fillText(s, x, y);
  }
  function layer(fn, alpha = 1) {
    if (alpha <= 0) return;
    g.save();
    g.globalAlpha *= alpha;
    fn();
    g.restore();
  }
  function shadow(fn) {
    layer(() => {
      g.shadowBlur = 46;
      g.shadowColor = "#29133428";
      g.shadowOffsetY = 20;
      fn();
    });
  }
  function brand(x, y, h, col = ink) {
    g.drawImage(logo, x, y, h, h);
    text("Capx", x + h * 1.23, y + h * 0.53, h * 0.86, col, 800);
  }
  function lines(x, y, w, n, col) {
    for (let i = 0; i < n; i++)
      box(x, y + i * 26, w * (i === n - 1 ? 0.63 : 1), 10, 6, col);
  }
  function sparkle(x, y, r, col) {
    layer(() => {
      g.translate(x, y);
      g.scale(r / 40, r / 40);
      g.fillStyle = col;
      g.fill(new Path2D("M0 -40Q3 -3 40 0Q3 3 0 40Q-3 3 -40 0Q-3 -3 0 -40"));
    });
  }
  window.frame = (t, poster = false) => {
    g.resetTransform();
    const ease = (start, len = 0.6) => {
      const k = clamp((t - start) / len);
      return k * k * k * (10 + k * (-15 + 6 * k));
    };
    const cut = ease(7.6, 0.85),
      end = ease(16.25, 0.85);
    const grey = "#60717f",
      rule = "#e8ebee",
      blue = "#198de1";
    function cursor(x, y, beat) {
      layer(() => {
        g.translate(x, y);
        const r = ease(beat, 0.5);
        if (r > 0 && r < 1)
          box(
            -54 * r,
            -54 * r,
            108 * r,
            108 * r,
            54 * r,
            null,
            "rgba(225,51,128," + (1 - r) + ")",
            5,
          );
        const press = 1 - 0.18 * Math.exp(-(((t - beat) * 13) ** 2));
        g.scale(press, press);
        const arrow = new Path2D(
          "M0 0 L10 52 L21 38 L34 60 L46 53 L33 31 L51 29 Z",
        );
        g.strokeStyle = white;
        g.lineWidth = 5;
        g.lineJoin = "round";
        g.stroke(arrow);
        g.fillStyle = ink;
        g.fill(arrow);
      });
    }
    function heading(lines, x, y, size) {
      lines.forEach((str, i) =>
        text(str, x, y + i * size * 1.22, size, ink, 830),
      );
    }
    function browser(x, y, w, h, domain) {
      shadow(() => box(x, y, w, h, 30, white));
      box(x, y, w, h, [30, 30, 0, 0], "#f8f8fa");
      box(x, y + 66, w, h - 66, [0, 0, 30, 30], white);
      ["#ff8293", "#ffc570", "#79c6a6"].forEach((col, i) =>
        dot(x + 40 + i * 24, y + 33, 8, col),
      );
      box(x + w / 2 - 190, y + 12, 380, 42, 20, white);
      text(domain, x + w / 2, y + 34, 21, grey, 550, "center");
      g.drawImage(logo, x + w - 67, y + 15, 36, 36);
      box(x, y, w, h, 30);
      g.clip();
    }
    function button(x, y, w, label, on = false) {
      box(x, y, w, 52, 26, on ? "#ffdfed" : "#f5f6f8", on ? "#ffbdd9" : rule);
      text(label, x + w / 2, y + 27, 22, on ? berry : ink, 670, "center");
    }
    function post(y, i) {
      const [name, handle, body, accent] = [
        [
          "Mina",
          "@minastudio",
          tr("分享一组新的图标设计。", "A new set of icons for the studio."),
          "#c0b5fe",
        ],
        [
          "Leo",
          "@motionlab",
          tr(
            "动效小技巧：试试先快后慢。",
            "Motion tip: start fast, then ease out.",
          ),
          "#ffb5d4",
        ],
        [
          "Ari",
          "@typeclub",
          tr(
            "今天的字体练习，做了一套数字。",
            "A little type study with numerals.",
          ),
          "#b0e5d7",
        ],
        [
          "Noa",
          "@pixels",
          tr(
            "这组配色来自一张旧唱片。",
            "A palette from an old record sleeve.",
          ),
          "#ffc587",
        ],
      ][i];
      const extra = i === 0 ? 38 : 0;
      if (!i)
        text(tr("↻   Kai 转帖了", "↻   Kai reposted"), 841, y + 24, 21, grey);
      const top = y + extra;
      dot(789, top + 49, 32, accent);
      text(name[0], 789, top + 50, 30, ink, 800, "center");
      text(name, 841, top + 34, 27, ink, 760);
      text(
        handle + "  ·  " + [2, 4, 6, 9][i] + "h",
        928,
        top + 34,
        22,
        grey,
        440,
      );
      text("•••", 1419, top + 36, 18, grey);
      text(body, 841, top + 82, 29, ink, 490);
      if (i === 1) {
        box(841, top + 114, 610, 130, 16, "#2a2736");
        for (let j = 0; j < 15; j++) {
          const v = j / 14;
          dot(
            880 + 529 * v,
            top + 216 - 75 * (1 - (1 - v) ** 3),
            10,
            "#ffb5d4",
          );
        }
      }
      const row = top + (i === 1 ? 276 : 133);
      ["♡  32", "↻  8", "↗  12", "···"].forEach((s, k) =>
        text(s, 844 + k * 165, row, 23, grey, 480),
      );
      box(731, row + 28, 800, 2, 0, rule);
    }
    if (cut < 1)
      layer(() => {
        g.translate(-1600 * cut, 0);
        box(0, 0, 1600, 900, 0, "#ffe4ef");
        brand(76, 75, 67);
        const change = ease(4.15, 0.55);
        text("X Quiet", 80, 272, 36, berry, 750);
        layer(
          () =>
            heading(
              tr(["刷 X 时，", "隐藏转帖。"], ["Hide reposts", "on X."]),
              75,
              377 - 55 * change,
              lang === "zh" ? 79 : 69,
            ),
          1 - change,
        );
        layer(
          () =>
            heading(
              tr(["读到这里，", "下次接着看。"], ["Mark your", "place on X."]),
              75,
              377 + 55 * (1 - change),
              lang === "zh" ? 73 : 72,
            ),
          change,
        );
        const initial = 1 - ease(0, 0.8);
        g.translate(initial * 300, initial * 35);
        browser(547, 72, 982, 755, "x.com/home");
        box(729, 138, 2, 690, 0, rule);
        g.fillStyle = ink;
        g.fill(
          new Path2D(
            "M602 171H617L633 192L652 171H658L636 196L660 228H645L627 205L607 228H600L624 201ZM611 176L648 223H652L615 176Z",
          ),
          "evenodd",
        );
        [
          tr("主页", "Home"),
          tr("探索", "Explore"),
          tr("通知", "Alerts"),
          tr("关注", "Following"),
          tr("书签", "Saved"),
        ].forEach((s, i) =>
          text(s, 635, 289 + 74 * i, 26, ink, i ? 520 : 800, "center"),
        );
        box(570, 634, 135, 57, 29, ink);
        text(tr("发帖", "Post"), 638, 663, 24, white, 700, "center");
        text(tr("为你推荐", "For you"), 932, 188, 27, grey, 540, "center");
        text(tr("正在关注", "Following"), 1305, 188, 27, ink, 740, "center");
        box(1246, 221, 118, 6, 3, blue);
        const hidden = ease(2.5, 0.63),
          mark = ease(5, 0.4);
        box(730, 227, 800, 2, 0, rule);
        g.drawImage(logo, 763, 252, 34, 34);
        button(
          820,
          242,
          175,
          hidden
            ? tr("显示转帖", "Show reposts")
            : tr("隐藏转帖", "Hide reposts"),
          hidden > 0,
        );
        button(
          1009,
          242,
          192,
          mark ? tr("已标记", "Marked ✓") : tr("标记读到这里", "Mark my place"),
          mark > 0,
        );
        layer(() => button(1216, 242, 166, tr("回到标记", "Resume")), mark);
        layer(() => {
          box(731, 308, 800, 520, 0);
          g.clip();
          layer(() => post(314 - 201 * hidden, 0), 1 - hidden);
          post(515 - 201 * hidden, 1);
          post(821 - 201 * hidden, 2);
          post(984 - 201 * hidden, 3);
        });
        layer(
          () =>
            cursor(
              929 + 205 * ease(3.85, 1.1) + 290 * (1 - ease(1.24, 1.2)),
              275 +
                240 * (1 - ease(1.24, 1.2)) +
                45 * Math.sin(Math.PI * ease(3.85, 1.1)),
              t < 4 ? 2.5 : 5,
            ),
          ease(0.85, 0.48) - ease(5.7, 0.53),
        );
      });
    if (cut > 0)
      layer(() => {
        g.translate((1 - cut) * 1600, 0);
        box(0, 0, 1600, 900, 0, "#efeaff");
        brand(76, 75, 67);
        const focus = ease(11, 0.93),
          install = ease(14, 0.47);
        text(
          tr("YouTube 学习工作台", "YouTube Focus"),
          80,
          261,
          34,
          "#675399",
          730,
        );
        heading(
          tr(
            ["收起推荐", "和评论。"],
            ["Hide related", "videos and", "comments."],
          ),
          75,
          357,
          lang === "zh" ? 79 : 62,
        );
        layer(() => {
          browser(546, 72, 982, 755, "youtube.com");
          box(592, 167, 54, 38, 11, "#ff0033");
          g.fillStyle = white;
          g.fill(new Path2D("M613 176L630 186L613 196Z"));
          text("YouTube", 653, 187, 33, ink, 830);
          box(880, 161, 434, 50, 25, white, "#dddde1");
          text(tr("搜索", "Search"), 907, 187, 23, grey, 450);
          layer(() => {
            g.translate(1220 + focus * 350, 242);
            for (let j = 0; j < 4; j++) {
              box(
                0,
                j * 136,
                148,
                96,
                12,
                ["#d5c6ff", "#ffced5", "#aee4de", "#ffd396"][j],
              );
              text(
                ["Aa", "⌘", "03", "↗"][j],
                74,
                j * 136 + 48,
                39,
                ink,
                750,
                "center",
              );
              lines(164, j * 136 + 12, 105, 3, "#e4e2e6");
            }
          }, 1 - focus);
          const w = 609 + 281 * focus,
            h = w * 0.5;
          layer(() => {
            g.translate(592, 242);
            g.scale(w / 890, w / 890);
            box(0, 0, 890, 445, 20, "#282439");
            for (let j = 0; j < 9; j++)
              box(104 + j * 85, 56, 1, 278, 0, "#47425a");
            for (let j = 0; j < 5; j++)
              box(104, 56 + j * 69, 680, 1, 0, "#47425a");
            g.beginPath();
            for (let x = 0; x <= 680; x += 2)
              g.lineTo(104 + x, 194 + 116 * Math.cos((x / 680) * Math.PI * 2));
            g.lineWidth = 9;
            g.strokeStyle = pink;
            g.stroke();
            const v = ((t - 8) * 0.2) % 1;
            dot(
              104 + 680 * v,
              194 + 116 * Math.cos(v * Math.PI * 2),
              21,
              "#ffdc90",
            );
            box(34, 370, 822, 5, 2, "#676375");
            box(34, 370, 195 + 11 * (t - 8), 5, 2, "#ff0033");
            box(49, 396, 7, 25, 1, white);
            box(62, 396, 7, 25, 1, white);
            text(
              "03:" + String(10 + Math.floor(t - 8)) + "   /   12:00",
              100,
              409,
              22,
              white,
              500,
            );
          });
          text(
            tr("动效入门：缓动曲线", "Motion design basics"),
            592,
            284 + h,
            33,
            ink,
            770,
          );
          text(tr("设计课堂", "Design Lab"), 592, 329 + h, 23, grey);
          layer(() => {
            text(tr("128 条评论", "128 comments"), 592, 402 + h, 26, ink, 690);
            dot(615, 461 + h, 24, pink);
            lines(662, 440 + h, 402, 2, rule);
          }, 1 - focus);
        });
        layer(
          () => {
            const y = 655 + 80 * (1 - ease(8.3, 0.6));
            shadow(() => box(65, y - 30, 451, 162, 25, white));
            g.drawImage(logo, 92, y - 5, 35, 35);
            text(tr("试用配方", "Try recipe"), 143, y + 13, 25);
            button(
              88,
              y + 54,
              174,
              focus ? tr("查看原样", "Original") : tr("预览效果", "Preview"),
            );
            box(273, y + 54, 218, 52, 26, ink);
            text(
              install
                ? tr("已启用 ✓", "Enabled ✓")
                : tr("安装并启用", "Install & enable"),
              382,
              y + 81,
              22,
              white,
              680,
              "center",
            );
            layer(
              () =>
                cursor(
                  195 + 198 * ease(12.8, 1.1) + 180 * (1 - ease(9.9, 1)),
                  y +
                    83 -
                    105 * (1 - ease(9.9, 1)) +
                    29 * Math.sin(Math.PI * ease(12.8, 1.1)),
                  t < 12 ? 11 : 14,
                ),
              ease(9.5, 0.48) - ease(14.6, 0.43),
            );
          },
          ease(8.3, 0.6),
        );
      });
    if (end > 0) {
      layer(() => {
        g.translate(800, 450);
        g.rotate(0.24 * end);
        const r = 1070 * end;
        box(-r, -r, r * 2, r * 2, r * 0.25, pink);
      });
      layer(
        () => {
          const s = ease(16.8, 0.72);
          g.translate(800, 450);
          g.scale(0.82 + s * 0.18, 0.82 + s * 0.18);
          brand(-239, -169, 132);
          text(
            tr("让常用网站，变成你喜欢的样子。", "Make the web yours."),
            0,
            87,
            76,
            ink,
            830,
            "center",
          );
          sparkle(-334, -80, 40, white);
          sparkle(319, -153, 26, white);
        },
        ease(16.83, 0.5),
      );
    }
    return c.toDataURL("image/jpeg", poster ? 0.96 : 0.945).split(",")[1];
  };
};
