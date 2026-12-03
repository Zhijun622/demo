# Run with Rscript docs/figures/draw_research_figures.R [output_directory]
# Requires base R with Cairo and an installed Simplified Chinese font.
library(grid)

# Some Windows shells supply a POSIX locale name that the R console cannot use.
if (.Platform$OS.type == "windows" && !l10n_info()[["UTF-8"]]) {
  invisible(Sys.setlocale("LC_CTYPE", ".UTF-8"))
}

args <- commandArgs(trailingOnly = TRUE)
script <- sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE))
output_dir <- if (length(args)) args[[1]] else dirname(script[[1]])
dir.create(output_dir, recursive = TRUE, showWarnings = FALSE)

default_font <- switch(Sys.info()[["sysname"]],
  Windows = "Microsoft YaHei", Darwin = "PingFang SC", "Noto Sans CJK SC"
)
font <- Sys.getenv("FIGURE_FONT", unset = default_font)
stopifnot(capabilities("cairo"))

ink <- "#172D37"
muted <- "#526872"
rule <- "#D3DFE3"
grid_rule <- "#E4ECEE"
accent <- "#0C6972"
left_colour <- "#086F78"
right_colour <- "#AA512B"
middle_colour <- "#4B616C"

# Use millimetres from the upper-left corner on both graphics devices.
x_mm <- function(x) unit(x, "mm")
y_mm <- function(y) unit(1, "npc") - unit(y, "mm")

label <- function(text, x, y, size, colour = ink, bold = FALSE,
                  align = "left", lineheight = 1.24) {
  grid.text(text, x_mm(x), y_mm(y), just = c(align, "centre"),
    gp = gpar(fontfamily = font, fontsize = size, lineheight = lineheight,
              fontface = if (bold) "bold" else "plain", col = colour))
}

segment <- function(x, y, xend, yend, colour = rule, width = 0.7) {
  grid.segments(x_mm(x), y_mm(y), x_mm(xend), y_mm(yend),
    gp = gpar(col = colour, lwd = width, lineend = "round"))
}

box <- function(x, y, width, height, fill) {
  grid.rect(x_mm(x), y_mm(y), x_mm(width), x_mm(height),
    just = c("left", "top"), gp = gpar(fill = fill, col = NA))
}

dot <- function(x, y, radius, fill, border = NA, width = 0.7) {
  grid.circle(x_mm(x), y_mm(y), r = x_mm(radius),
    gp = gpar(fill = fill, col = border, lwd = width))
}

ellipse <- function(x, y, rx, ry, fill, border) {
  theta <- seq(0, 2 * pi, length.out = 121)
  grid.polygon(x_mm(x + rx * cos(theta)), y_mm(y + ry * sin(theta)),
    gp = gpar(fill = fill, col = border, lwd = 0.6))
}

export_figure <- function(stem, width_mm, height_mm, draw) {
  width_in <- width_mm / 25.4
  height_in <- height_mm / 25.4
  path <- file.path(output_dir, stem)

  png(paste0(path, ".png"), width = width_in, height = height_in,
      units = "in", res = 600, type = "cairo", bg = "white", antialias = "gray")
  tryCatch(draw(), finally = dev.off())

  svg(paste0(path, ".svg"), width = width_in, height = height_in,
      family = font, bg = "white", antialias = "gray")
  tryCatch(draw(), finally = dev.off())
}

barriers <- data.frame(
  factor = c("家庭经济负担重", "康复机构资源不足", "距离远／交通不便",
             "早期筛查不足／发现晚", "家庭认知不足"),
  percent = c(34, 26, 18, 13, 9),
  detail = c("康复周期长、费用高，\n家庭难以长期负担。",
             "专业机构与服务能力有限，\n排队时间长。",
             "优质机构多集中在城市，\n农村和偏远地区就医不便。",
             "早期识别率低，\n可能错过最佳干预期。",
             "对康复重要性的认识不足，\n存在观望或依赖自愈的情况。")
)
barriers <- barriers[order(barriers$percent, decreasing = TRUE), ]

draw_barriers <- function() {
  grid.newpage()
  label("脑瘫儿童未能接受规范康复的主要影响因素", 9, 15.5, 19, bold = TRUE)
  label("基于相关调查研究及公开资料整理", 9, 25.2, 10.5, muted)
  segment(9, 32.5, 190, 32.5, accent, 1.25)

  start <- 63
  mm_per_percent <- 1.67
  notes_x <- 141
  label("影响因素", 9, 41.0, 9.3, muted, bold = TRUE)
  label("占比", start, 41.0, 9.3, muted, bold = TRUE)
  label("因素说明", notes_x, 41.0, 9.3, muted, bold = TRUE)

  ticks <- seq(0, 40, 10)
  tick_x <- start + ticks * mm_per_percent
  segment(tick_x, 52, tick_x, 111, grid_rule)
  segment(start, 52, start, 111, "#A9BCC1", 0.9)
  label(paste0(ticks, "%"), tick_x, 48.5, 8.1, muted, align = "centre")

  rows <- seq(58, by = 12, length.out = nrow(barriers))
  breaks <- head(rows, -1) + 6
  segment(9, breaks, 57, breaks, grid_rule, 0.55)
  segment(notes_x, breaks, 190, breaks, grid_rule, 0.55)
  label(barriers$factor, 9, rows, 11, bold = TRUE)
  label(barriers$detail, notes_x, rows, 9.0, muted)

  widths <- barriers$percent * mm_per_percent
  bar_colours <- c(accent, rep("#3B868C", nrow(barriers) - 1L))
  box(start, rows - 2.5, widths, 5, bar_colours)
  label(paste0(barriers$percent, "%"), start + widths + 2.8, rows,
        11.2, accent, bold = TRUE)

  segment(9, 116, 190, 116)
  label("原图将占比标注为多选调查结果。不同调查样本及地区的比例可能有差异。",
        9, 121.3, 8.2, muted)
  label("原图参考中国残联、国家卫健委及相关文献调查数据整理（2022–2024 年）。",
        9, 125.9, 8.2, muted)
}

# Landmark IDs and connectivity follow MediaPipe Pose Landmarker.
# https://developers.google.com/edge/api/mediapipe/python/mp/tasks/vision/PoseLandmark
# https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/python/solutions/pose_connections.py
landmarks <- data.frame(
  id = 0:32,
  name = c("鼻尖", "左眼内侧", "左眼中心", "左眼外侧", "右眼内侧", "右眼中心", "右眼外侧",
           "左耳", "右耳", "左嘴角", "右嘴角", "左肩", "右肩", "左肘", "右肘", "左腕", "右腕",
           "左小指", "右小指", "左食指", "右食指", "左拇指", "右拇指", "左髋", "右髋", "左膝", "右膝",
           "左踝", "右踝", "左脚跟", "右脚跟", "左足尖", "右足尖")
)
landmarks$colour <- middle_colour
landmarks$colour[startsWith(landmarks$name, "左")] <- left_colour
landmarks$colour[startsWith(landmarks$name, "右")] <- right_colour

edges <- matrix(c(
   0, 1,   1, 2,   2, 3,   3, 7,   0, 4,   4, 5,   5, 6,   6, 8,   9,10,
  11,12,  11,13,  13,15,  15,17,  15,19,  15,21,  17,19,
  12,14,  14,16,  16,18,  16,20,  16,22,  18,20,
  11,23,  12,24,  23,24,  23,25,  24,26,  25,27,  26,28,
  27,29,  28,30,  29,31,  30,32,  27,31,  28,32
), byrow = TRUE, ncol = 2)

# Face geometry is shared by the main skeleton and the enlargement.
face <- data.frame(
  id = 0:10,
  x = c(0, 3.4, 6.3, 9.2, -3.4, -6.3, -9.2, 12.5, -12.5, 3.3, -3.3),
  y = c(0, -6.5, -7.1, -6.5, -6.5, -7.1, -6.5, -2.8, -2.8, 7.2, 7.2),
  label_x = c(0, 3.6, 8.4, 13.2, -3.6, -8.4, -13.2, 17.3, -17.3, 4.5, -4.5),
  label_y = c(4.45, -13, -13, -13, -13, -13, -13, 0.3, 0.3, 12.7, 12.7)
)

# Screen-right is the subject's left in this front-facing schematic.
right_body <- data.frame(
  id = c(12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32),
  x = c(42.8, 32.7, 23.0, 13.8, 16.6, 24.4, 48.2, 42.8, 47.2, 50.7, 39.5),
  y = c(79.2, 92.8, 87.3, 87.1, 78.5, 81.5, 109.0, 131.0, 151.3, 159.6, 160.3),
  label_x = c(40.9, 32.8, 21.9, 11.8, 14.3, 27.8, 42.3, 36.9, 41.9, 52.6, 34.7),
  label_y = c(74.2, 98.3, 92.3, 91.8, 73.2, 77.4, 109.0, 131.0, 147.5, 164.4, 161.5)
)
left_body <- transform(right_body, id = id - 1L, x = 116 - x, label_x = 116 - label_x)
body <- rbind(right_body, left_body)

position_face <- function(cx, cy, scale) {
  transform(face, x = cx + scale * x, y = cy + scale * y,
                  label_x = cx + scale * label_x, label_y = cy + scale * label_y)
}

draw_connections <- function(points, radius, width) {
  selected <- edges[edges[, 1] %in% points$id & edges[, 2] %in% points$id, , drop = FALSE]
  from <- match(selected[, 1], points$id)
  to <- match(selected[, 2], points$id)
  pair_colour <- landmarks$colour[points$id[from] + 1L]
  pair_colour[pair_colour != landmarks$colour[points$id[to] + 1L]] <- middle_colour
  segment(points$x[from], points$y[from], points$x[to], points$y[to], pair_colour, width)
  dot(points$x, points$y, radius, landmarks$colour[points$id + 1L], "white", 0.65)
}

draw_numbers <- function(points, radius, size) {
  colours <- landmarks$colour[points$id + 1L]
  dx <- points$label_x - points$x
  dy <- points$label_y - points$y
  segment(points$x + dx * 0.25, points$y + dy * 0.25,
          points$label_x, points$label_y, colours, 0.58)
  dot(points$label_x, points$label_y, radius, "white", colours)
  label(as.character(points$id), points$label_x, points$label_y, size,
        colours, bold = TRUE, align = "centre")
}

name_entries <- function(ids, x, y) {
  rows <- landmarks[ids + 1L, ]
  dot(x + 2.05, y, 2.05, rows$colour)
  label(as.character(rows$id), x + 2.05, y, 6.65, "white", bold = TRUE, align = "centre")
  label(rows$name, x + 5.6, y, 9.2)
}

draw_pose <- function() {
  grid.newpage()
  label("MediaPipe 姿态识别关键点", 9, 14, 20, bold = TRUE)
  label("正面示意图（33 个关键点）", 9, 23.4, 10.5, muted)
  dot(c(163, 187), 23.4, 1.15, c(right_colour, left_colour))
  label(c("受测者右侧", "受测者左侧"), c(166, 190), 23.4, 8.5, muted)
  segment(9, 30.8, 206, 30.8, accent, 1.25)

  box(9, 35.7, 98, 138.5, "#F4F8F9")
  label("全身骨架", 13, 42.2, 11, bold = TRUE)
  ellipse(58, 62.6, 9.6, 11.0, "#FFFFFF", rule)
  torso <- body[match(c(12, 11, 23, 24), body$id), ]
  grid.polygon(x_mm(torso$x), y_mm(torso$y), gp = gpar(fill = "#E3EEF0", col = NA))
  draw_connections(position_face(58, 63.0, 0.61), 0.78, 1.8)
  draw_connections(body, 1.03, 2.45)
  draw_numbers(body, 2.1, 7.1)

  label("面部放大", 116, 42.2, 11, bold = TRUE)
  segment(116, 46.3, 206, 46.3)
  ellipse(136, 67.5, 15, 16.8, "#F4F8F9", rule)
  face_detail <- position_face(136, 68.1, 1)
  draw_connections(face_detail, 0.92, 1.8)
  draw_numbers(face_detail, 1.85, 6.9)
  name_entries(0, 157, 52.1)
  face_rows <- seq(58.5, 84.1, by = 6.4)
  name_entries(c(4, 5, 6, 8, 10), 157, face_rows)
  name_entries(c(1, 2, 3, 7, 9), 182, face_rows)

  label("躯干与上肢", 116, 94.0, 11, bold = TRUE)
  segment(116, 98.1, 206, 98.1)
  arm_rows <- seq(103.5, by = 5.75, length.out = 6)
  name_entries(c(12, 14, 16, 18, 20, 22), 116, arm_rows)
  name_entries(c(11, 13, 15, 17, 19, 21), 162, arm_rows)

  label("髋部与下肢", 116, 141.3, 11, bold = TRUE)
  segment(116, 145.4, 206, 145.4)
  leg_rows <- seq(150.6, by = 5.55, length.out = 5)
  name_entries(c(24, 26, 28, 30, 32), 116, leg_rows)
  name_entries(c(23, 25, 27, 29, 31), 162, leg_rows)

  segment(9, 179, 206, 179)
  label("左右以受测者自身为准。足尖对应 MediaPipe 的 FOOT_INDEX。", 9, 184.3, 8.4, muted)
}

export_figure("rehabilitation_barriers", 199, 132, draw_barriers)
export_figure("mediapipe_pose_landmarks", 215, 191, draw_pose)
