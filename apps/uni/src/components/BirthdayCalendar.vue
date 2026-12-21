<script setup lang="ts">
import { computed, ref } from 'vue';
import { birthdayCalendar, weekdays, type Birthday } from '../../../../src/lib/birthday-calendar';
import { asset } from '../shared/assets';
import WikiButton from './WikiButton.vue';
import WikiImage from './WikiImage.vue';
import WikiLink from './WikiLink.vue';

defineOptions({ options: { styleIsolation: 'apply-shared' } });
const props = defineProps<{ birthdays: Birthday[]; now: number }>();
const selected = ref<number>();
const calendar = computed(() => birthdayCalendar(props.birthdays, props.now, selected.value));
</script>

<template>
  <section class="home-calendar" aria-labelledby="calendar-title">
    <view class="birthday-head">
      <h2 id="calendar-title" class="home-directory-title">
        <WikiImage alt="" class="official-star-bullet" :src="asset('official/star-brown.png')" mode="aspectFit" />友邻生日月历
      </h2>
      <view class="birthday-nav">
        <WikiButton class="birthday-switch" title="上个月" aria-label="上个月" @click="selected = calendar.monthId - 1">‹</WikiButton>
        <text class="birthday-month" aria-live="polite">{{ calendar.year }}年{{ calendar.month }}月</text>
        <WikiButton class="birthday-switch" title="下个月" aria-label="下个月" @click="selected = calendar.monthId + 1">›</WikiButton>
        <WikiButton class="birthday-switch birthday-reset" @click="selected = undefined">今天</WikiButton>
      </view>
    </view>
    <view class="birthday-grid">
      <text v-for="weekday in weekdays" :key="weekday" class="birthday-weekday">{{ weekday }}</text>
      <view v-for="cell in calendar.cells" :key="cell.index" class="birthday-cell"
        :class="{ 'has-birthday': cell.friends.length, 'is-today': cell.today, 'is-blank': !cell.day }">
        <text v-if="cell.day" class="birthday-number" :aria-current="cell.today ? 'date' : undefined">{{ cell.day }}</text>
        <WikiLink v-for="friend in cell.friends" :key="friend.npcId" class="birthday-friend" :href="friend.href" :aria-label="friend.label" :title="friend.label">
          <WikiImage v-if="friend.avatar" :src="asset(friend.avatar)" class="birthday-avatar" mode="aspectFit" alt="" />
          <text :class="{ 'birthday-name': friend.avatar }">{{ friend.name }}</text>
        </WikiLink>
      </view>
    </view>
  </section>
</template>
