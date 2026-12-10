<script setup lang="ts">
import { computed } from "vue";
import { asset } from "../shared/assets";
import type { HomeData } from "../shared/home";
import WikiLink from "./WikiLink.vue";

const props = defineProps<{ home: HomeData; now: number }>();
const day = 86_400_000;
const shortDate = (value: string) => value.slice(5, 10).replace("-", ".");
const milestones = computed(() => props.home.milestones ?? []);
const tracks = computed(() => {
  const rows = props.home.activities.flatMap(activity => activity.startTime && activity.endTime ? [{
    ...activity, start: Date.parse(activity.startTime), end: Date.parse(activity.endTime),
    range: [activity.startTime, activity.endTime].map(shortDate).join(" — "),
  }] : []);
  const limited = props.home.codes.filter(code => code.startTime && code.endTime);
  if (limited.length) {
    const starts = limited.map(code => code.startTime!).sort();
    const ends = limited.map(code => code.endTime!).sort();
    rows.push({
      id: "codes-limited", title: "前瞻直播兑换码", category: "限时福利", color: "purple", region: "",
      url: "/#homeCodesDesk", startTime: starts[0], endTime: ends[ends.length - 1],
      start: Date.parse(starts[0]), end: Date.parse(ends[ends.length - 1]),
      range: shortDate(starts[0]) + " — " + shortDate(ends[ends.length - 1]),
    });
  }
  return rows;
});
const dates = computed(() => {
  const points = [...tracks.value.flatMap(row => [row.start, row.end]), ...milestones.value.map(item => Date.parse(item.date + "T00:00:00+08:00"))];
  const start = Math.min(...points, props.now) - 2 * day;
  const span = Math.max(...points, props.now) + 2 * day - start;
  return { start, span };
});
const percent = (time: number) => (time - dates.value.start) * 100 / dates.value.span;
const ticks = computed(() => Array.from({ length: 6 }, (_, index) => ({
  position: index * 20,
  label: shortDate(new Date(dates.value.start + dates.value.span * index / 5 + 8 * 3_600_000).toISOString()),
})));
const position = (value: number) => ({ left: value + "%" });
</script>

<template>
  <section class="events-timeline-card timeline-v2 home-calendar" aria-labelledby="calendar-title">
    <header class="timeline-card-head">
      <view class="timeline-head-left">
        <image class="official-star-bullet" :src="asset('official/star-brown.png')" mode="aspectFit" />
        <h2 id="calendar-title" class="timeline-head-title">谷地日程轴</h2>
        <text class="timeline-head-sub">活动与兑换码周期一览</text>
      </view>
      <view class="timeline-milestones-legend" aria-label="重要节点">
        <view v-for="item in milestones" :id="item.id" :key="item.id" class="timeline-ms-chip" :title="item.desc">
          <text class="tl-ms-dot" :class="'is-' + (item.color || 'gold')" />
          <text>{{ shortDate(item.date) }}</text><b>{{ item.title }}</b>
        </view>
      </view>
    </header>
    <view class="timeline-board timeline-board-full">
      <view class="timeline-axis-row timeline-axis-full">
        <view class="timeline-track-col">
          <view class="timeline-axis-ticks">
            <view v-for="tick in ticks" :key="tick.position" class="timeline-tick-pin"
              :class="{ 'is-shift-right': tick.position === 0, 'is-shift-left': tick.position === 100 }" :style="position(tick.position)">
              <i /><b>{{ tick.label }}</b>
            </view>
            <b class="timeline-today-badge" :style="position(percent(now))">今天</b>
          </view>
        </view>
      </view>
      <view class="timeline-rows-wrap timeline-rows-full">
        <view class="timeline-grid-lines" aria-hidden="true">
          <view v-for="tick in ticks" :key="tick.position" class="timeline-grid-line" :style="position(tick.position)" />
        </view>
        <view class="timeline-today-line timeline-today-line-full" :style="position(percent(now))" />
        <WikiLink v-for="row in tracks" :key="row.id" :href="row.url" class="timeline-row timeline-row-full" :title="row.title + ' · ' + row.range">
          <view class="timeline-track-col"><view class="timeline-track-bg timeline-track-tall">
            <view class="timeline-bar timeline-bar-merged" :class="'timeline-bar-' + (row.color || 'gold')"
              :style="{ left: percent(row.start) + '%', width: percent(row.end) - percent(row.start) + '%' }">
              <view class="tl-bar-left">
                <text class="tl-bar-dot" /><text class="tl-bar-cat">{{ row.category }}</text><text class="tl-bar-title">{{ row.title }}</text>
              </view>
              <view class="tl-bar-meta">
                <text class="tl-bar-range">{{ row.range }}</text>
                <text class="tl-bar-status">{{ now < row.start ? '即将开始' : now > row.end ? '已结束' : '进行中' }}</text>
              </view>
            </view>
          </view></view>
        </WikiLink>
      </view>
    </view>
  </section>
</template>
