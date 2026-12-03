# 步态周期信号特征实验

## 特征

- F1/F2/F3：跟、趾、踝相对骨盆的水平方向位置，先按视频宽高转像素，再以投影腿长归一化。
- F4：踝相对位置与基于真实源 PTS 的速度组合。
- F5/F6：膝角和髋角的二维投影角。
- F7/F8：双足绝对水平分离与二维分离，均不依赖左右标签次序。
- F9：F7/F8 的身份不变组合。

缺点、时间倒退或超过 150 ms 的间断不会被跨越。曲线位于 [docs/figures/stage86-phase3](../figures/stage86-phase3/)，叠加 C6 候选；有单人开发标注的样本另叠加 DEV 线。

|视频|特征|观测覆盖率|
|---|---|---|
|LJMU-side-bright-walk.mp4|F1_heel_x|95.7%|
|LJMU-side-bright-walk.mp4|F2_toe_x|95.7%|
|LJMU-side-bright-walk.mp4|F3_ankle_x|95.7%|
|LJMU-side-bright-walk.mp4|F4_position_velocity|92.9%|
|LJMU-side-bright-walk.mp4|F5_knee_angle|95.7%|
|LJMU-side-bright-walk.mp4|F6_hip_angle|95.7%|
|LJMU-side-bright-walk.mp4|F7_horizontal_separation|95.7%|
|LJMU-side-bright-walk.mp4|F8_foot_distance_2d|95.7%|
|LJMU-side-bright-walk.mp4|F9_combined|95.7%|
|LJMU-side-left-walk.mp4|F1_heel_x|100.0%|
|LJMU-side-left-walk.mp4|F2_toe_x|100.0%|
|LJMU-side-left-walk.mp4|F3_ankle_x|100.0%|
|LJMU-side-left-walk.mp4|F4_position_velocity|99.3%|
|LJMU-side-left-walk.mp4|F5_knee_angle|100.0%|
|LJMU-side-left-walk.mp4|F6_hip_angle|100.0%|
|LJMU-side-left-walk.mp4|F7_horizontal_separation|82.5%|
|LJMU-side-left-walk.mp4|F8_foot_distance_2d|82.5%|
|LJMU-side-left-walk.mp4|F9_combined|82.5%|
|LJMU-side-walk.mp4|F1_heel_x|100.0%|
|LJMU-side-walk.mp4|F2_toe_x|100.0%|
|LJMU-side-walk.mp4|F3_ankle_x|100.0%|
|LJMU-side-walk.mp4|F4_position_velocity|98.4%|
|LJMU-side-walk.mp4|F5_knee_angle|100.0%|
|LJMU-side-walk.mp4|F6_hip_angle|100.0%|
|LJMU-side-walk.mp4|F7_horizontal_separation|90.6%|
|LJMU-side-walk.mp4|F8_foot_distance_2d|90.6%|
|LJMU-side-walk.mp4|F9_combined|90.6%|
|side-crop.mp4|F1_heel_x|95.8%|
|side-crop.mp4|F2_toe_x|95.8%|
|side-crop.mp4|F3_ankle_x|95.8%|
|side-crop.mp4|F4_position_velocity|93.0%|
|side-crop.mp4|F5_knee_angle|95.8%|
|side-crop.mp4|F6_hip_angle|95.8%|
|side-crop.mp4|F7_horizontal_separation|95.8%|
|side-crop.mp4|F8_foot_distance_2d|95.8%|
|side-crop.mp4|F9_combined|95.8%|
|side-walk.mp4|F1_heel_x|100.0%|
|side-walk.mp4|F2_toe_x|100.0%|
|side-walk.mp4|F3_ankle_x|100.0%|
|side-walk.mp4|F4_position_velocity|85.7%|
|side-walk.mp4|F5_knee_angle|100.0%|
|side-walk.mp4|F6_hip_angle|100.0%|
|side-walk.mp4|F7_horizontal_separation|100.0%|
|side-walk.mp4|F8_foot_distance_2d|100.0%|
|side-walk.mp4|F9_combined|100.0%|

方法思想参考 [Hii et al. 2023](https://doi.org/10.3390/s23146489) 的髋足相对位置与峰谷，但没有照搬其滤波参数；位置/速度组合参考 [Kim et al. 2022](https://doi.org/10.1371/journal.pone.0275878)，其三维标记点输入与本项目二维 MediaPipe 点不等价。
