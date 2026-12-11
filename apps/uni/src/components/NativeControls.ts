import { defineComponent, h } from "vue";

// Use browser form and keyboard behavior on H5 without the uni-app wrappers.
export const NativeButton = defineComponent({
  setup(_, { slots }) {
    return () => h("button", slots.default?.());
  },
});

export const NativeInput = defineComponent({
  setup() {
    return () => h("input");
  },
});
