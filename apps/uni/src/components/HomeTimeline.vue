<script setup lang="ts">
import { computed } from "vue";
import { birthdayOnTimeline, currentCalendarMonth, timelineDate, timelineRange, timelineRatio } from "../../../../src/lib/timeline-calendar";
import { asset } from "../shared/assets";
import type { HomeData } from "../shared/home";
import WikiImage from "./WikiImage.vue";
import WikiLink from "./WikiLink.vue";

defineOptions({ options: { styleIsolation: "apply-shared" } });
const props = defineProps<{ home: HomeData; now: number }>();
const shortDate = (value: string) => value.slice(5, 10).replace("-", ".");
const month = computed(() => currentCalendarMonth(props.now));
const birthdays = computed(() => props.home.birthdays.flatMap(birthday => {
  const event = birthdayOnTimeline(birthday, month.value, props.now);
  return event ? [{ ...birthday, ...event }] : [];
}).sort((a, b) => a.day - b.day));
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
const dates = computed(() => timelineRange(month.value, tracks.value.map(({ start, end }) => ({ startMs: start, endMs: end }))));
const percent = (time: number) => timelineRatio(time, dates.value) * 100;
const ticks = computed(() => Array.from({ length: 6 }, (_, index) => ({
  position: index * 20,
  label: timelineDate(dates.value.startMs + (dates.value.endMs - dates.value.startMs) * index / 5),
})));
function barStyle(start: number, end: number) {
  return { left: percent(start) + "%", width: percent(end) - percent(start) + "%" };
}
const position = (value: number) => ({ left: value + "%" });
</script>

<template>
  <section class="events-timeline-card timeline-v2 home-calendar" aria-labelledby="calendar-title">
    <header class="timeline-card-head">
      <view class="timeline-head-left">
        <WikiImage alt="" class="official-star-bullet" :src="asset('official/star-brown.png')" mode="aspectFit" />
        <h2 id="calendar-title" class="timeline-head-title">谷地日程轴</h2>
      </view>
      <view class="timeline-birthdays" aria-labelledby="calendar-birthdays-title">
        <h3 id="calendar-birthdays-title" class="timeline-birthdays-title">本月友邻生日</h3>
        <WikiLink v-for="birthday in birthdays" :key="birthday.npcId" class="timeline-ms-chip timeline-birthday-chip"
          :class="'birthday-' + birthday.status" :data-birthday-status="birthday.status" :href="'/neighbors/' + birthday.npcId + '/'">
          <text>{{ timelineDate(birthday.startMs) }}</text><b class="timeline-birthday-name">{{ birthday.name }}</b>
          <text class="timeline-birthday-status">{{ birthday.label }}</text>
        </WikiLink>
        <text v-if="!birthdays.length" class="timeline-birthdays-empty">本月暂无友邻生日</text>
      </view>
    </header>
    <view class="timeline-board timeline-board-full">
      <view class="timeline-axis-row timeline-axis-full">
        <view class="timeline-track-col">
          <view class="timeline-axis-ticks">
            <view v-for="tick in ticks" :key="tick.position" class="timeline-tick-pin"
              :class="{ 'is-shift-right': tick.position === 0, 'is-shift-left': tick.position === 100 }" :style="position(tick.position)">
              <i class="timeline-tick-dot" /><b class="timeline-tick-label">{{ tick.label }}</b>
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
              :style="barStyle(row.start, row.end)">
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
        <WikiLink v-for="birthday in birthdays" :key="birthday.npcId" class="timeline-row timeline-row-full timeline-birthday-row"
          :class="'birthday-' + birthday.status" :data-birthday-status="birthday.status" :href="'/neighbors/' + birthday.npcId + '/'">
          <view class="timeline-track-col"><view class="timeline-track-bg timeline-track-tall">
            <view class="timeline-birthday-marker" :class="{ 'is-label-left': percent(birthday.startMs) > 50 }"
              :style="position(percent(birthday.startMs))">
              <i class="timeline-birthday-dot" aria-hidden="true" /><span>{{ timelineDate(birthday.startMs) }} · {{ birthday.name }}生日</span>
              <text class="sr-only">{{ birthday.label }}</text>
            </view>
          </view></view>
        </WikiLink>
      </view>
    </view>
  </section>
</template>
