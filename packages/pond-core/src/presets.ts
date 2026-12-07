// Domain-agnostic starter presets showcasing non-meal-train use cases for Pond Pick.
import { DEFAULT_RULES, type BowlConfig, type BowlItemInput } from './types';

export interface BowlPreset {
  id: string;
  name: string;
  tagline: string;
  emoji: string;
  config: BowlConfig;
  items: BowlItemInput[];
}

export const PRESETS: readonly BowlPreset[] = [
  {
    id: 'potluck',
    name: 'Neighborhood Potluck',
    tagline: 'Coordinate mains, sides, drinks, desserts & supplies without five bowls of potato salad.',
    emoji: '🧺',
    config: {
      title: 'Block Party Potluck',
      subtitle: 'Saturday 4:00 PM at Oak Park Pavilion',
      instructions: 'Catch any dish or supply slot you want to cover. Nothing is locked until you confirm it in your tray.',
      categories: [
        { id: 'main', label: 'Main dish', icon: '🍲', color: '#c8553d', finish: 'clear' },
        { id: 'side', label: 'Side / salad', icon: '🥗', color: '#6a9975', finish: 'frosted' },
        { id: 'drink', label: 'Drinks & ice', icon: '🧊', color: '#457b9d', finish: 'striped' },
        { id: 'dessert', label: 'Dessert', icon: '🧁', color: '#b56576', finish: 'gold' },
        { id: 'supply', label: 'Gear & supplies', icon: '🪑', color: '#8f6b99', finish: 'woven' },
      ],
      claimFields: [
        { id: 'what', label: 'What are you bringing?', type: 'text', required: true, placeholder: 'e.g. Veggie skewers, lemonade & cups' },
        { id: 'servings', label: 'Roughly how many servings?', type: 'select', options: ['6–8 people', '10–15 people', '20+ crowd size', 'N/A (gear/supply)'] },
        { id: 'note', label: 'Dietary tags or notes (optional)', type: 'text', placeholder: 'e.g. Gluten-free, nut-free, needs an outlet' },
      ],
      rules: { ...DEFAULT_RULES, goalOptions: [1, 2, 3], goalUnit: 'items', holdSeconds: 300, maxHeldPerPlayer: 6 },
    },
    items: [
      { label: 'Grill Main #1', categoryId: 'main', tag: 'Hot', description: 'Burgers, sausages, skewers, or marinated tofu.' },
      { label: 'Grill Main #2', categoryId: 'main', tag: 'Hot', description: 'Second main dish to anchor the grill.' },
      { label: 'Veggie Main', categoryId: 'main', tag: 'Plant-based', description: 'Hearty meatless main everyone can enjoy.' },
      { label: 'Pasta or Grain Bowl', categoryId: 'main', tag: 'Room temp' },
      { label: 'Big Green Salad', categoryId: 'side', tag: 'Fresh' },
      { label: 'Seasonal Fruit Platter', categoryId: 'side', tag: 'Fresh' },
      { label: 'Chips & Dips', categoryId: 'side', size: 'small', tag: 'Snack' },
      { label: 'Buns & Condiments', categoryId: 'side', size: 'small', tag: 'Basics' },
      { label: 'Sparkling Water & Sodas', categoryId: 'drink', tag: 'Cold' },
      { label: 'Lemonade / Iced Tea', categoryId: 'drink', tag: 'Cold' },
      { label: '2 Bags of Ice + Cooler', categoryId: 'drink', urgent: true, tag: 'Needed first' },
      { label: 'Cookies or Brownies', categoryId: 'dessert', size: 'small', tag: 'Sweet' },
      { label: 'Pie or Cake', categoryId: 'dessert', tag: 'Sweet' },
      { label: 'Plates, Napkins & Utensils', categoryId: 'supply', urgent: true, tag: 'Setup' },
      { label: 'Folding Table + Cloth', categoryId: 'supply', tag: 'Setup' },
      { label: 'Bluetooth Speaker', categoryId: 'supply', size: 'small', tag: 'Vibes' },
      { label: 'Trash & Recycling Bags', categoryId: 'supply', size: 'small', tag: 'Cleanup' },
    ],
  },
  {
    id: 'volunteer',
    name: 'Community Volunteer Shifts',
    tagline: 'Fill event stations, check-in tables, water stops & teardown crews with live collision handling.',
    emoji: '🤝',
    config: {
      title: 'Autumn 5K & Park Festival',
      subtitle: 'Sunday 7:30 AM – 2:00 PM · Riverside Trailhead',
      instructions: 'Grab shifts that fit your morning or afternoon. You can inspect details in your tray before committing.',
      categories: [
        { id: 'setup', label: 'Setup crew', icon: '⛺', color: '#d98e54', finish: 'woven' },
        { id: 'checkin', label: 'Check-in & bib desk', icon: '📋', color: '#457b9d', finish: 'clear' },
        { id: 'course', label: 'Course & water', icon: '💧', color: '#2a9d8f', finish: 'striped' },
        { id: 'kids', label: 'Kids & info booth', icon: '🎈', color: '#c46b7d', finish: 'frosted' },
        { id: 'cleanup', label: 'Teardown crew', icon: '🧹', color: '#7b5ea7', finish: 'gold' },
      ],
      claimFields: [
        { id: 'shirt', label: 'Volunteer T-shirt size', type: 'select', required: true, options: ['S', 'M', 'L', 'XL', 'No shirt needed'] },
        { id: 'early', label: 'I can arrive 15 minutes before my shift starts', type: 'checkbox', required: true },
        { id: 'note', label: 'Notes or buddy pairing (optional)', type: 'text', placeholder: 'e.g. Volunteering with Jordan' },
      ],
      rules: { ...DEFAULT_RULES, goalOptions: [1, 2], goalUnit: 'shifts', holdSeconds: 300, maxHeldPerPlayer: 5 },
    },
    items: [
      { label: 'Pop-up Tents & Banners', categoryId: 'setup', tag: '7:30 AM', urgent: true, description: 'Help stake 4 shade canopies near the start line.' },
      { label: 'Course Cones & Signs', categoryId: 'setup', tag: '7:30 AM', description: 'Place mile markers along the paved river loop.' },
      { label: 'Bib Pickup A–L', categoryId: 'checkin', tag: '8:00 AM' },
      { label: 'Bib Pickup M–Z', categoryId: 'checkin', tag: '8:00 AM' },
      { label: 'Same-Day Registration', categoryId: 'checkin', tag: '8:00 AM' },
      { label: 'Water Stop Mile 1', categoryId: 'course', tag: '9:00 AM', description: 'Hand out paper cups and cheer on runners.' },
      { label: 'Water Stop Mile 2', categoryId: 'course', tag: '9:00 AM', urgent: true },
      { label: 'Turnaround Marshal', categoryId: 'course', tag: '9:00 AM' },
      { label: 'Finish Line Medals', categoryId: 'course', tag: '9:30 AM' },
      { label: 'Face Paint & Chalk', categoryId: 'kids', tag: '10:30 AM' },
      { label: 'Lost & Found / Info', categoryId: 'kids', tag: '10:30 AM', size: 'small' },
      { label: 'Photographer (Candid)', categoryId: 'kids', tag: 'Flexible', size: 'small' },
      { label: 'Pack Tents & Tables', categoryId: 'cleanup', tag: '1:00 PM' },
      { label: 'Trail Sweep & Trash', categoryId: 'cleanup', tag: '1:00 PM' },
    ],
  },
  {
    id: 'chores',
    name: 'Weekly Household Chores',
    tagline: 'Turn roommate or family reset day into a quick 30-second hippo draft.',
    emoji: '🏡',
    config: {
      title: 'Sunday House Reset',
      subtitle: 'Pick your share before Sunday evening',
      instructions: 'Small marbles are quick 5-minute wins; glowing marbles are overdue from last week.',
      categories: [
        { id: 'kitchen', label: 'Kitchen', icon: '🧽', color: '#2a9d8f', finish: 'clear' },
        { id: 'living', label: 'Living & floors', icon: '🧹', color: '#d4a946', finish: 'woven' },
        { id: 'bath', label: 'Bath & laundry', icon: '🧺', color: '#5b8fa3', finish: 'frosted' },
        { id: 'outside', label: 'Yard & trash', icon: '🌿', color: '#6a9975', finish: 'striped' },
        { id: 'errand', label: 'Errands', icon: '🛒', color: '#c8553d', finish: 'gold' },
      ],
      claimFields: [
        { id: 'when', label: 'When will you knock it out?', type: 'select', required: true, options: ['Today', 'Tomorrow', 'Mid-week', 'By Sunday night'] },
        { id: 'note', label: 'Quick note (optional)', type: 'text', placeholder: 'e.g. Need more dish tabs first' },
      ],
      rules: { ...DEFAULT_RULES, goalOptions: [2, 3, 4], goalUnit: 'chores', holdSeconds: 240, maxHeldPerPlayer: 6 },
    },
    items: [
      { label: 'Clean Fridge & Toss Old', categoryId: 'kitchen', urgent: true, tag: '20 min' },
      { label: 'Stove & Counters Deep Wipe', categoryId: 'kitchen', tag: '15 min' },
      { label: 'Unload Dishwasher', categoryId: 'kitchen', size: 'small', tag: '5 min' },
      { label: 'Vacuum Living & Rugs', categoryId: 'living', tag: '20 min' },
      { label: 'Mop Entryway & Hall', categoryId: 'living', tag: '15 min' },
      { label: 'Dust Shelves & Plants', categoryId: 'living', size: 'small', tag: '10 min' },
      { label: 'Scrub Main Bathroom', categoryId: 'bath', urgent: true, tag: '25 min' },
      { label: 'Wash & Fold Towels', categoryId: 'bath', tag: '15 min' },
      { label: 'Trash & Recycling to Curb', categoryId: 'outside', size: 'small', tag: '5 min' },
      { label: 'Water Porch Plants', categoryId: 'outside', size: 'small', tag: '5 min' },
      { label: 'Sweep Front Steps', categoryId: 'outside', tag: '10 min' },
      { label: 'Grocery Staples Run', categoryId: 'errand', tag: '30 min' },
      { label: 'Drop Off Returns', categoryId: 'errand', size: 'small', tag: '15 min' },
    ],
  },
  {
    id: 'bugbash',
    name: 'Team Bug Bash & Polish',
    tagline: 'Claim papercuts, docs fixes, and test gaps during a Friday engineering polish session.',
    emoji: '🐛',
    config: {
      title: 'Friday Quality Bash',
      subtitle: '2-hour team sprint · grab 1–2 tickets at a time',
      instructions: 'Catch a marble to inspect the ticket scope, then confirm in your tray so nobody duplicates work.',
      categories: [
        { id: 'ui', label: 'UI & UX', icon: '🎨', color: '#c46b7d', finish: 'clear' },
        { id: 'api', label: 'API & Perf', icon: '⚡', color: '#e09f3e', finish: 'gold' },
        { id: 'test', label: 'Tests & QA', icon: '🧪', color: '#2a9d8f', finish: 'striped' },
        { id: 'docs', label: 'Docs & DX', icon: '📘', color: '#5b8fa3', finish: 'frosted' },
        { id: 'ops', label: 'Tooling', icon: '🔧', color: '#7b5ea7', finish: 'woven' },
      ],
      claimFields: [
        { id: 'branch', label: 'Branch or PR link (optional)', type: 'text', placeholder: 'e.g. fix/keyboard-trap' },
        { id: 'eta', label: 'Target wrap-up', type: 'select', options: ['Within 1 hour', 'End of bash', 'Monday follow-up'] },
      ],
      rules: { ...DEFAULT_RULES, goalOptions: [1, 2, 3], goalUnit: 'tickets', holdSeconds: 300, maxHeldPerPlayer: 4 },
    },
    items: [
      { label: 'Fix Mobile Drawer Focus Trap', categoryId: 'ui', tag: 'P1', urgent: true, description: 'Escape key should close the drawer and restore focus.' },
      { label: 'Dark Mode Contrast on Badges', categoryId: 'ui', tag: '2 pts' },
      { label: 'Empty State Copy Audit', categoryId: 'ui', size: 'small', tag: '1 pt' },
      { label: 'Cache Slow Avatar Queries', categoryId: 'api', tag: 'P1', urgent: true },
      { label: 'Add Pagination to Exports', categoryId: 'api', tag: '3 pts' },
      { label: 'Rate Limit Auth Retry', categoryId: 'api', tag: '2 pts' },
      { label: 'Playwright Smoke for Checkout', categoryId: 'test', tag: '3 pts' },
      { label: 'Fuzz Input Parser Edge Cases', categoryId: 'test', tag: '2 pts' },
      { label: 'Update Quickstart Env Table', categoryId: 'docs', size: 'small', tag: '1 pt' },
      { label: 'Add Architecture Diagram', categoryId: 'docs', tag: '2 pts' },
      { label: 'Pin Node Version in CI', categoryId: 'ops', size: 'small', tag: '1 pt' },
      { label: 'Speed Up Vitest Sharding', categoryId: 'ops', tag: '2 pts' },
    ],
  },
];

export function getPreset(id: string): BowlPreset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0];
}
