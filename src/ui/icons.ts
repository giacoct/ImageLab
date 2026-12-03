/**
 * The icons settings can name (`ChoiceOption.icon` in core/params.ts): the
 * core stays free of components, and only these are bundled.
 */

import type { Component } from "svelte";

import AlignCenterHorizontal from "@lucide/svelte/icons/align-center-horizontal";
import AlignCenterVertical from "@lucide/svelte/icons/align-center-vertical";
import AlignEndHorizontal from "@lucide/svelte/icons/align-end-horizontal";
import AlignEndVertical from "@lucide/svelte/icons/align-end-vertical";
import AlignStartHorizontal from "@lucide/svelte/icons/align-start-horizontal";
import AlignStartVertical from "@lucide/svelte/icons/align-start-vertical";
import Ban from "@lucide/svelte/icons/ban";
import Calendar from "@lucide/svelte/icons/calendar";
import Columns2 from "@lucide/svelte/icons/columns-2";
import ContactRound from "@lucide/svelte/icons/contact-round";
import FileText from "@lucide/svelte/icons/file-text";
import ImagePlus from "@lucide/svelte/icons/image-plus";
import Link from "@lucide/svelte/icons/link";
import Mail from "@lucide/svelte/icons/mail";
import MapPin from "@lucide/svelte/icons/map-pin";
import MessageSquare from "@lucide/svelte/icons/message-square";
import Phone from "@lucide/svelte/icons/phone";
import RectangleHorizontal from "@lucide/svelte/icons/rectangle-horizontal";
import RectangleVertical from "@lucide/svelte/icons/rectangle-vertical";
import Rows2 from "@lucide/svelte/icons/rows-2";
import Wifi from "@lucide/svelte/icons/wifi";

export const ICONS: Record<string, Component<{ size?: number }>> = {
  "align-center-horizontal": AlignCenterHorizontal,
  "align-center-vertical": AlignCenterVertical,
  "align-end-horizontal": AlignEndHorizontal,
  "align-end-vertical": AlignEndVertical,
  "align-start-horizontal": AlignStartHorizontal,
  "align-start-vertical": AlignStartVertical,
  ban: Ban,
  calendar: Calendar,
  "columns-2": Columns2,
  "contact-round": ContactRound,
  "file-text": FileText,
  "image-plus": ImagePlus,
  link: Link,
  mail: Mail,
  "map-pin": MapPin,
  "message-square": MessageSquare,
  phone: Phone,
  "rectangle-horizontal": RectangleHorizontal,
  "rectangle-vertical": RectangleVertical,
  "rows-2": Rows2,
  wifi: Wifi,
};
