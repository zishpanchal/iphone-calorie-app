# iPhone Calorie Tracker App

## Overview

A React Native calorie tracking app that lets users log the food they eat throughout the day. The core experience revolves around a **smart search bar** that can understand any food input — whether it's a dish from a specific restaurant (e.g., "Osmow's chicken on the rocks") or a general homemade/cooked item (e.g., "Boiled chicken").

The goal is to make calorie logging as frictionless as possible by accepting natural, conversational food descriptions.

---

## Core Concept

- **Single smart search bar** as the primary UI element.
- User types any food description in plain language.
- The app resolves it to a food item with calorie/macro data.
- Supports two categories of input:
  - **Restaurant foods** — dishes from known restaurants (Osmow's, McDonald's, Chipotle, etc.) with accurate menu-based nutrition data.
  - **General/homemade foods** — common cooked or raw foods (e.g., "Boiled chicken", "2 eggs scrambled", "bowl of rice").

---

## Target Platform

- **iOS** (primary target — iPhone)
- Built with **React Native** (Expo or bare workflow — TBD)

---

## MVP Features (v1)

1. **Smart Food Search Bar**
   - Accepts natural language food input.
   - Returns matching food items with calorie and basic macro info (protein, carbs, fat).
   - Handles fuzzy/partial matches gracefully.

2. **Daily Food Log**
   - Users can add foods to a daily log.
   - Shows a running total of calories (and optionally macros) for the day.
   - Organized by date.

3. **Food Detail View**
   - When a food item is selected from search results, show its nutritional breakdown.
   - Allow the user to adjust serving size before logging.

4. **Nutrition Data Source**
   - **Primary:** [USDA FoodData Central API](https://fdc.nal.usda.gov/api-guide) — free API key, lab-verified nutrition data for 300k+ generic & branded foods.
   - **Secondary:** [Open Food Facts](https://world.openfoodfacts.org/) — open-source, no API key needed. Good for branded/packaged items.
   - **Fallback:** Mock data for offline/development, AI/LLM estimation for unrecognized items (future).
   - Smart query router automatically picks the best source based on input.

---

## Planned / Future Features (v2+)

- **Meal grouping** — organize entries by Breakfast, Lunch, Dinner, Snacks.
- **Calorie goal setting** — set a daily calorie target and track progress.
- **History & trends** — view past days, weekly averages, streaks.
- **Barcode scanner** — scan packaged food to auto-fill nutrition data.
- **Favorites / Recent foods** — quick-add frequently logged items.
- **Custom food entries** — manually enter nutrition info for foods not in the database.
- **AI-powered estimation** — use an LLM to estimate calories when exact data isn't available (e.g., "my mom's butter chicken").
- **Photo-based logging** — snap a photo of a meal and have AI estimate the food and calories.
- **User accounts & cloud sync** — persist data across devices.
- **Widget support** — iOS home screen widget showing daily calorie progress.

---

## Tech Stack

| Layer            | Technology                        |
| ---------------- | --------------------------------- |
| Framework        | **React Native (Expo)** ✅         |
| Language         | **TypeScript** ✅                  |
| Navigation       | **React Navigation** ✅            |
| State Management | **Zustand** ✅                     |
| Local Storage    | **AsyncStorage** ✅                |
| Nutrition API    | **USDA FoodData Central** (primary) + **Open Food Facts** (branded) ✅ |
| Styling          | **React Native StyleSheet** ✅     |

---

## App Structure (Preliminary)

```
src/
├── components/        # Reusable UI components (SearchBar, FoodCard, etc.)
├── screens/           # App screens (HomeScreen, SearchScreen, FoodDetailScreen)
├── services/          # API calls and data fetching logic
├── store/             # State management (daily log, user preferences)
├── utils/             # Helpers, formatters, constants
├── types/             # TypeScript type definitions
└── assets/            # Images, fonts, icons
```

---

## Key UX Principles

- **Speed over perfection** — logging food should take < 10 seconds.
- **Forgiving input** — the search should handle typos, abbreviations, and casual descriptions.
- **Minimal friction** — no mandatory sign-up for MVP; data stored locally first.
- **Clean, minimal UI** — the search bar is the hero; everything else supports it.

---

## Open Questions / Decisions Needed

- [x] Expo managed workflow vs bare React Native? → **Using Expo**
- [x] Which nutrition API to use as primary source? → **USDA FoodData Central + Open Food Facts**
- [ ] Local-only storage for MVP or cloud from the start?
- [ ] How to handle foods with no exact match (estimate vs. reject)?
- [ ] Monetization model (free, freemium, one-time purchase)?

---

## Getting Started

### Prerequisites

- Node.js (v16 or newer)
- npm or yarn
- Expo Go app on your iPhone (for testing)

### Installation

1. Clone/navigate to the project:
   ```bash
   cd iphone-calorie-app
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Get a free USDA API key at https://fdc.nal.usda.gov/api-key-signup

4. Set up environment variables:
   ```bash
   cp .env.example .env
   # Add your USDA API key:
   # EXPO_PUBLIC_USDA_API_KEY=your_api_key
   ```
   > The app works without an API key (uses mock data), but real search requires the USDA key.

### Running the App

Start the development server:
```bash
npm start
```

Then:
- Press `i` to open in iOS Simulator (requires Xcode on macOS)
- Or scan the QR code with the Expo Go app on your iPhone

### Project Structure

```
src/
├── components/        # Reusable UI components
├── screens/           # App screens
│   ├── HomeScreen.tsx     # Daily food log & calorie totals
│   └── SearchScreen.tsx   # Smart food search interface
├── services/          # API calls and data fetching
│   └── foodService.ts     # Food search & nutrition API
├── store/             # Zustand state management
│   └── foodStore.ts       # Daily log state
├── types/             # TypeScript type definitions
│   └── food.ts            # Food & nutrition types
└── utils/             # Helpers, formatters, constants
```

---

## Open Questions / Decisions Needed

- [x] Expo managed workflow vs bare React Native? → **Using Expo**
- [x] TypeScript or JavaScript? → **Using TypeScript**
- [x] Package manager? → **Using npm**

---

## Status

� **Development ready** — Project scaffolded with Expo + TypeScript. Basic navigation and state management in place. Ready for feature development!

### What's Built
- ✅ Expo + TypeScript project setup
- ✅ React Navigation (Home ↔ Search screens)
- ✅ Zustand state store for daily food logs
- ✅ Basic UI for home screen (calorie display, food log, macros)
- ✅ Search screen UI with placeholder food search
- ✅ TypeScript types for food items and nutrition data

### Next Steps
1. ~~Choose and integrate a nutrition API~~ → **Done (USDA + Open Food Facts)**
2. ~~Implement real food search functionality~~ → **Done (tiered search pipeline)**
3. Add serving size adjustment before logging
4. Persist daily logs to AsyncStorage
5. Add date navigation to view past days

---

*This document serves as the living project plan. Update it as decisions are made and features are built.*
