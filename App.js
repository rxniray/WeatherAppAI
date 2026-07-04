import React, {
  useState, useEffect, useCallback, useRef, useMemo,
} from 'react';
import {
  StyleSheet, View, Text, TextInput, TouchableOpacity,
  ScrollView, ActivityIndicator, StatusBar, Platform,
  Keyboard, Dimensions, LayoutAnimation, Animated,
  RefreshControl, Modal, TouchableWithoutFeedback, Alert,
  FlatList, Pressable,
} from 'react-native';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';

// ─── 🔑 GEMINI API KEY ───────────────────────────────────────────────────────
const GEMINI_API_KEY = '';
// ─────────────────────────────────────────────────────────────────────────────

const { width: SW, height: SH } = Dimensions.get('window');
const AI_CACHE_TTL_MS  = 30 * 60 * 1000; // 30 хвилин
const AI_TEMP_DELTA    = 2;               // °C
const MAX_HISTORY      = 5;

const INITIAL_CITIES = [ { id: '1', name: 'Київ',  lat: 50.4501, lon: 30.5234 },];

// ─── Погодні дані ─────────────────────────────────────────────────────────────
const WEATHER_CODES = {
  0:  { label: 'Ясно',              emoji: '☀️', type: 'clear'  },
  1:  { label: 'Переважно ясно',    emoji: '🌤️', type: 'partly' },
  2:  { label: 'Мінлива хмарність', emoji: '⛅',  type: 'partly' },
  3:  { label: 'Хмарно',            emoji: '☁️',  type: 'cloudy' },
  45: { label: 'Туман',             emoji: '🌫️', type: 'foggy'  },
  48: { label: 'Паморозний туман',  emoji: '🌫️', type: 'foggy'  },
  51: { label: 'Мряка',             emoji: '🌦️', type: 'rain'   },
  53: { label: 'Помірна мряка',     emoji: '🌦️', type: 'rain'   },
  55: { label: 'Густа мряка',       emoji: '🌧️', type: 'rain'   },
  61: { label: 'Слабкий дощ',       emoji: '🌧️', type: 'rain'   },
  63: { label: 'Помірний дощ',      emoji: '🌧️', type: 'rain'   },
  65: { label: 'Сильний дощ',       emoji: '🌧️', type: 'rain'   },
  71: { label: 'Слабкий сніг',      emoji: '❄️',  type: 'snow'   },
  73: { label: 'Помірний сніг',     emoji: '🌨️', type: 'snow'   },
  75: { label: 'Сильний снігопад',  emoji: '❄️',  type: 'snow'   },
  80: { label: 'Зливи',             emoji: '⛈️',  type: 'storm'  },
  81: { label: 'Помірні зливи',     emoji: '⛈️',  type: 'storm'  },
  82: { label: 'Сильні зливи',      emoji: '⛈️',  type: 'storm'  },
  95: { label: 'Гроза',             emoji: '⛈️',  type: 'storm'  },
  99: { label: 'Сильна гроза',      emoji: '🌩️',  type: 'storm'  },
};

// Контрастніші градієнти під кожен тип погоди
const BG_GRADIENTS = {
  clear:  ['#0c4a6e', '#0284c7', '#fbbf24'],
  partly: ['#1e1b4b', '#3730a3', '#0ea5e9'],
  cloudy: ['#111827', '#374151', '#6b7280'],
  foggy:  ['#1f2937', '#4b5563', '#9ca3af'],
  rain:   ['#020617', '#0c2340', '#0c4a6e'],
  snow:   ['#0c1a2e', '#0369a1', '#7dd3fc'],
  storm:  ['#000000', '#1e1b4b', '#6b21a8'],
};

const BLOB_COLORS = {
  clear:  ['#fbbf24', '#0ea5e9', '#fde047'],
  partly: ['#818cf8', '#38bdf8', '#f59e0b'],
  cloudy: ['#9ca3af', '#6b7280', '#d1d5db'],
  foggy:  ['#d1d5db', '#9ca3af', '#e5e7eb'],
  rain:   ['#0ea5e9', '#075985', '#38bdf8'],
  snow:   ['#e0f2fe', '#7dd3fc', '#bae6fd'],
  storm:  ['#a855f7', '#581c87', '#e879f9'],
};

function getWeatherInfo(code) {
  return WEATHER_CODES[code] || { label: 'Невідомо', emoji: '🌡️', type: 'partly' };
}
function getUVLabel(uv) {
  if (uv <= 2) return 'Низький';
  if (uv <= 5) return 'Помірний';
  if (uv <= 7) return 'Високий';
  if (uv <= 10) return 'Дуже високий';
  return 'Екстремальний';
}
function getAQILabel(aqi) {
  if (aqi == null) return 'Н/Д';
  if (aqi <= 20)  return 'Відмінна';
  if (aqi <= 40)  return 'Гарна';
  if (aqi <= 60)  return 'Помірна';
  if (aqi <= 80)  return 'Погана';
  if (aqi <= 100) return 'Дуже погана';
  return 'Небезпечна';
}
function getAQIColor(aqi) {
  if (aqi == null) return '#94a3b8';
  if (aqi <= 20)  return '#22c55e';
  if (aqi <= 40)  return '#84cc16';
  if (aqi <= 60)  return '#f59e0b';
  if (aqi <= 80)  return '#ef4444';
  return '#9333ea';
}
function formatWindSpeed(kmh) {
  return `${Math.round(kmh / 3.6)} м/с`;
}
function getWindDir(deg) {
  const d = ['Пн','Пн-Пн-Сх','Пн-Сх','Сх-Пн-Сх','Сх','Сх-Пд-Сх','Пд-Сх','Пд-Пд-Сх',
             'Пд','Пд-Пд-Зх','Пд-Зх','Зх-Пд-Зх','Зх','Зх-Пн-Зх','Пн-Зх','Пн-Пн-Зх'];
  return d[Math.round(deg / 22.5) % 16];
}
function getActivities(type, temp) {
  if (type === 'storm' || type === 'rain') return [
    { icon: 'run-fast', label: 'Біг',               status: 'поганий',     color: '#ef4444' },
    { icon: 'bicycle',  label: 'Велосипед',          status: 'поганий',     color: '#ef4444' },
    { icon: 'hiking',   label: 'Пішохідний туризм', status: 'поганий',     color: '#ef4444' },
  ];
  if (type === 'snow') return [
    { icon: 'snowflake', label: 'Лижі',              status: 'гарний',      color: '#38bdf8' },
    { icon: 'run-fast',  label: 'Біг',               status: 'задовільний', color: '#f59e0b' },
    { icon: 'bicycle',  label: 'Велосипед',         status: 'поганий',     color: '#ef4444' },
  ];
  return [
    { icon: 'run-fast', label: 'Біг',                status: temp > 30 ? 'задовільний' : 'гарний', color: temp > 30 ? '#f59e0b' : '#22c55e' },
    { icon: 'bicycle',  label: 'Велосипед',          status: 'гарний',     color: '#22c55e' },
    { icon: 'hiking',   label: 'Пішохідний туризм',  status: temp < 10 ? 'задовільний' : 'гарний', color: temp < 10 ? '#f59e0b' : '#22c55e' },
  ];
}

// ─── Анімовані blob-плями фону ────────────────────────────────────────────────
function AnimatedBlobs({ colors }) {
  const anims = useRef([
    { x: new Animated.Value(0), y: new Animated.Value(0) },
    { x: new Animated.Value(0), y: new Animated.Value(0) },
    { x: new Animated.Value(0), y: new Animated.Value(0) },
  ]).current;

  useEffect(() => {
    const makeLoop = (anim, range, duration) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(anim, { toValue: range,    duration, useNativeDriver: true }),
          Animated.timing(anim, { toValue: -range/2, duration: duration * 0.7, useNativeDriver: true }),
          Animated.timing(anim, { toValue: 0,        duration: duration * 0.5, useNativeDriver: true }),
        ])
      );

    const loops = [
      makeLoop(anims[0].x, 30, 7000), makeLoop(anims[0].y, 20, 9000),
      makeLoop(anims[1].x, 25, 11000), makeLoop(anims[1].y, 35, 8000),
      makeLoop(anims[2].x, 20, 6000), makeLoop(anims[2].y, 28, 10000),
    ];
    loops.forEach(l => l.start());
    return () => loops.forEach(l => l.stop());
  }, [anims]);

  const blobs = [
    { size: 280, top: -60,  right: -80,  idx: 0 },
    { size: 240, top: 250,  left:  -100, idx: 1 },
    { size: 200, bottom: 120, right: -50, idx: 2 },
  ];

  return (
    <>
      {blobs.map((b, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            width: b.size, height: b.size,
            borderRadius: b.size / 2,
            backgroundColor: colors[i] || '#7C83FD',
            opacity: 0.22,
            top: b.top, left: b.left, right: b.right, bottom: b.bottom,
            transform: [{ translateX: anims[b.idx].x }, { translateY: anims[b.idx].y }],
          }}
        />
      ))}
    </>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────
function SkeletonBox({ width, height, style }) {
  const anim = useRef(new Animated.Value(0.3)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(anim, { toValue: 0.65, duration: 700, useNativeDriver: true }),
      Animated.timing(anim, { toValue: 0.3,  duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [anim]);
  return <Animated.View style={[{ width, height, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.18)', opacity: anim }, style]} />;
}

function SkeletonWeather() {
  return (
    <>
      <BlurView intensity={30} tint="dark" style={[s.mainCard, { paddingVertical: 36 }]}>
        <SkeletonBox width={80} height={80} style={{ borderRadius: 40, marginBottom: 16 }} />
        <SkeletonBox width={150} height={72} style={{ borderRadius: 12, marginBottom: 14 }} />
        <SkeletonBox width={110} height={18} style={{ borderRadius: 6, marginBottom: 8 }} />
        <SkeletonBox width={140} height={14} style={{ borderRadius: 6 }} />
      </BlurView>
      <View style={s.conditionsGrid}>
        {[1,2,3,4,5,6].map(i => (
          <View key={i} style={s.condCard}>
            <SkeletonBox width={28} height={28} style={{ borderRadius: 14 }} />
            <SkeletonBox width={60} height={20} style={{ borderRadius: 6, marginTop: 6 }} />
            <SkeletonBox width={80} height={12} style={{ borderRadius: 5, marginTop: 4 }} />
          </View>
        ))}
      </View>
    </>
  );
}

// ─── Typewriter ефект для тексту ШІ ──────────────────────────────────────────
function TypewriterText({ text, style }) {
  const [displayed, setDisplayed] = useState('');
  useEffect(() => {
    setDisplayed('');
    if (!text) return;
    let i = 0;
    const iv = setInterval(() => {
      i++;
      setDisplayed(text.slice(0, i));
      if (i >= text.length) clearInterval(iv);
    }, 14);
    return () => clearInterval(iv);
  }, [text]);
  return <Text style={style}>{displayed}</Text>;
}

// ─── Плавна анімація числа температури ───────────────────────────────────────
function AnimatedTemp({ value, style }) {
  const animVal = useRef(new Animated.Value(value)).current;
  const [display, setDisplay] = useState(Math.round(value));
  useEffect(() => {
    const id = animVal.addListener(({ value: v }) => setDisplay(Math.round(v)));
    Animated.timing(animVal, { toValue: value, duration: 650, useNativeDriver: false }).start();
    return () => animVal.removeListener(id);
  }, [value]);
  return <Text style={style}>{display}°</Text>;
}

// ─── AI Loader з пульсацією ───────────────────────────────────────────────────
function AILoader() {
  const [dots, setDots] = useState('');
  useEffect(() => {
    const dotsIv = setInterval(() => setDots(d => d.length >= 3 ? '' : d + '.'), 450);
    const hapticIv = setInterval(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }, 1500);
    return () => { clearInterval(dotsIv); clearInterval(hapticIv); };
  }, []);

  return (
    <View style={s.loaderRow}>
      <ActivityIndicator size="small" color="#e879f9" />
      <Text style={s.loaderText}>ШІ-асистент думає{dots}</Text>
    </View>
  );
}

// ─── Індикатор сторінок (замінює вкладки міст) ───────────────────────────────
function CityIndicator({ cities, activeId }) {
  const idx = cities.findIndex(c => c.id === activeId);
  if (cities.length <= 1) return null;

  if (cities.length <= 6) {
    return (
      <View style={s.indicatorTextRow}>
        {cities.map((c, i) => (
          <View key={c.id} style={s.indicatorItem}>
            <Text
              style={[s.indicatorCity, i === idx && s.indicatorCityActive]}
              numberOfLines={1}
            >
              {c.name}
            </Text>
            {i < cities.length - 1 && <Text style={s.indicatorSep}>•</Text>}
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={s.indicatorDotsRow}>
      {cities.map((c, i) => (
        <View key={c.id} style={[s.dot, i === idx && s.dotActive]} />
      ))}
    </View>
  );
}

// ─── Онбординг-екран ─────────────────────────────────────────────────────────
function OnboardingScreen({ onAllow, onSkip }) {
  return (
    <View style={s.onboardingRoot}>
      <LinearGradient colors={['#0a0a2e','#1a1060','#0e4a8f']} style={StyleSheet.absoluteFillObject} />
      <AnimatedBlobs colors={BLOB_COLORS.partly} />
      <View style={s.onboardingContent}>
        <Text style={s.onboardingEmoji}>📍</Text>
        <Text style={s.onboardingTitle}>Де ви зараз?</Text>
        <Text style={s.onboardingDesc}>
          Нам потрібна ваша геолокація, щоб показати точний прогноз та підібрати одяг через ШІ-асистента.
        </Text>
        <TouchableOpacity onPress={onAllow} activeOpacity={0.85} style={s.onboardingBtnWrapper}>
          <LinearGradient colors={['#a78bfa','#7C83FD','#38bdf8']} start={{x:0,y:0}} end={{x:1,y:1}} style={s.onboardingBtn}>
            <Ionicons name="locate" size={20} color="#fff" />
            <Text style={s.onboardingBtnText}>Дозволити геолокацію</Text>
          </LinearGradient>
        </TouchableOpacity>
        <TouchableOpacity onPress={onSkip} style={s.onboardingSkip} hitSlop={{top:12, bottom:12, left:20, right:20}}>
          <Text style={s.onboardingSkipText}>Пропустити, показати Київ</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── Офлайн-банер ─────────────────────────────────────────────────────────────
function OfflineBanner({ lastUpdate }) {
  const time = lastUpdate ? new Date(lastUpdate).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <View style={s.offlineBanner}>
      <Ionicons name="cloud-offline-outline" size={16} color="#f59e0b" />
      <Text style={s.offlineText}>
        {`Мережа недоступна. Показуємо збережені дані${time ? ` за ${time}` : ''}.`}
      </Text>
    </View>
  );
}

// ─── Підказки для ШІ ─────────────────────────────────────────────────────────
const AI_PROMPTS = [
  { label: '👕 Що вдягнути?',          text: 'Що вдягнути сьогодні з урахуванням погоди?' },
  { label: '🍖 Будуть шашлики?', text: 'Чи підходит ця погода для відпочинку на природі та шашликів?' },
  { label: '📅 Що на вихідних?',    text: 'Яка погода очікується на вихідних та що порадиш запланувати?' },
];

// ─── API ─────────────────────────────────────────────────────────────────────
async function searchCities(query) {
  if (query.length < 2) return [];
  try {
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=5&language=uk`
    );
    if (!res.ok) return [];
    const data = await res.json();
    return data.results || [];
  } catch { return []; }
}

async function fetchWeather(lat, lon) {
  const [wRes, aqiRes] = await Promise.allSettled([
    fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,` +
      `wind_speed_10m,wind_direction_10m,weather_code,surface_pressure,precipitation,uv_index` +
      `&hourly=temperature_2m,precipitation_probability,weather_code` +
      `&daily=temperature_2m_max,temperature_2m_min,weather_code` +
      `&wind_speed_unit=kmh&timezone=auto&forecast_days=7`
    ),
    fetch(
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=european_aqi`
    ),
  ]);

  if (wRes.status === 'rejected' || !wRes.value.ok) throw new Error('Помилка отримання погоди');
  const w = await wRes.value.json();
  const c = w.current;

  let aqi = null;
  if (aqiRes.status === 'fulfilled' && aqiRes.value.ok) {
    const aqiData = await aqiRes.value.json();
    aqi = aqiData.current?.european_aqi ?? null;
  }

  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const date = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const localISO = `${year}-${month}-${date}T${hours}`;

  const startIdx = w.hourly.time.findIndex(t => t.startsWith(localISO));
  const baseIdx  = startIdx >= 0 ? startIdx : 0;

  const hourly = [];
  for (let i = 0; i < 24; i++) {
    const idx = baseIdx + i;
    if (idx < w.hourly.time.length) {
      hourly.push({
        time:   i === 0 ? 'Зараз' : w.hourly.time[idx].slice(11, 16),
        temp:   Math.round(w.hourly.temperature_2m[idx]),
        precip: w.hourly.precipitation_probability[idx] ?? 0,
        code:   w.hourly.weather_code[idx],
      });
    }
  }

  const dayNames = ['Нд','Пн','Вт','Ср','Чт','Пт','Сб'];
  const daily = [];
  for (let i = 1; i <= 6; i++) {
    if (i < w.daily.time.length) {
      const d = new Date(w.daily.time[i]);
      daily.push({
        day: dayNames[d.getDay()],
        max: Math.round(w.daily.temperature_2m_max[i]),
        min: Math.round(w.daily.temperature_2m_min[i]),
        code: w.daily.weather_code[i],
      });
    }
  }

  return {
    temperature:   Math.round(c.temperature_2m),
    feelsLike:     Math.round(c.apparent_temperature),
    humidity:      c.relative_humidity_2m,
    windSpeed:     c.wind_speed_10m,
    windDir:       getWindDir(c.wind_direction_10m),
    weatherCode:   c.weather_code,
    pressure:      c.surface_pressure?.toFixed(1) ?? '—',
    precipitation: (c.precipitation ?? 0).toFixed(1),
    uvIndex:       Math.round(c.uv_index ?? 0),
    tempMax:       Math.round(w.daily.temperature_2m_max[0]),
    tempMin:       Math.round(w.daily.temperature_2m_min[0]),
    aqi, hourly, daily,
    fetchedAt: Date.now(),
  };
}

async function fetchAIAdvice(weather, cityName, customPrompt) {
  const info = getWeatherInfo(weather.weatherCode);
  const context =
    `Місто: ${cityName}. Погода: ${info.label}, ${weather.temperature}°C, ` +
    `відчувається як ${weather.feelsLike}°C, вітер ${formatWindSpeed(weather.windSpeed)}, ` +
    `вологість ${weather.humidity}%, УФ: ${weather.uvIndex}. `;
  const prompt = customPrompt
    ? `Ти — турботливий ШІ-асистент з погоди. ${context}${customPrompt} Відповідай коротко (2-3 речення) українською мовою.`
    : `Ти — турботливий та дотепний ШІ-асистент. ${context}Напиши коротку (до 3 речень) пораду українською: що вдягнути, чи брати парасольку, який настрій дня.`;
   
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${GEMINI_API_KEY}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 512, thinkingConfig: { thinkingBudget: 0 } },
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.error?.message || `Gemini (${res.status})`);
    }
    const data = await res.json();
    const parts = data.candidates?.[0]?.content?.parts || [];
    const finalText = parts
      .filter(p => !p.thought && p.text)
      .map(p => p.text)
      .join(' ')
      .trim();
    return finalText || 'Не вдалося отримати пораду.';
  } catch (e) {
    clearTimeout(timeout);
    if (e.name === 'AbortError') throw new Error('Час очікування вичерпано');
    throw e;
  }
}

// ─── Сторінка одного міста (вміст, що гортається вертикально) ────────────────
function CityPage({
  city, entry, isOffline, refreshing, onRefresh,
  aiState, onAskAI, onDeletePress,
}) {
  const isLoading = !entry || entry.loading;
  const weather = entry?.data;
  const weatherError = entry?.error;
  const weatherInfo = weather ? getWeatherInfo(weather.weatherCode) : null;
  const weatherType = weatherInfo?.type || 'partly';
  const aqiColor = weather ? getAQIColor(weather.aqi) : '#94a3b8';

  const fadeAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!isLoading && weather) {
      fadeAnim.setValue(0);
      Animated.timing(fadeAnim, { toValue: 1, duration: 420, useNativeDriver: true }).start();
    }
  }, [isLoading, weather?.fetchedAt]);

  const isAIRelevant = aiState.aiCityId === city.id;
  const showAdvice = isAIRelevant && (aiState.aiLoading || aiState.advice || aiState.aiError);

  return (
    <ScrollView
      style={{ width: SW }}
      contentContainerStyle={s.container}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => onRefresh(city)}
          tintColor="#7C83FD"
          colors={['#7C83FD', '#38bdf8']}
        />
      }
    >
      {isOffline && weather && <OfflineBanner lastUpdate={weather.fetchedAt} />}

      {isLoading && <SkeletonWeather />}

      {!isLoading && weatherError && (
        <View style={s.errorCard}>
          <Ionicons name="warning-outline" size={28} color="#e879f9" />
          <Text style={s.errorText}>{weatherError}</Text>
        </View>
      )}

      {!isLoading && weather && (
        <Animated.View style={{ opacity: fadeAnim }}>
          {/* Головна картка — залишаємо Blur */}
          <BlurView intensity={30} tint="dark" style={s.mainCard}>
            <LinearGradient
              colors={['rgba(167,139,250,0.4)','rgba(56,189,248,0.15)','transparent']}
              start={{x:0,y:0}} end={{x:1,y:1}} style={s.cardTopBorder}
            />
            <TouchableOpacity
              style={s.menuBtn}
              onPress={() => onDeletePress(city)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="ellipsis-vertical" size={18} color="rgba(255,255,255,0.5)" />
            </TouchableOpacity>
            <Text style={s.weatherEmoji}>{weatherInfo.emoji}</Text>
            <AnimatedTemp value={weather.temperature} style={s.temperature} />
            <Text style={s.tempRange}>{weather.tempMin}° ~ {weather.tempMax}°  ·  {weatherInfo.label}</Text>
            <Text style={s.feelsLike}>Відчувається як {weather.feelsLike}°</Text>
            <View style={s.locationRow}>
              <Ionicons name="location-sharp" size={14} color="#38bdf8" />
              <Text style={s.cityNameMain}>{city.name}</Text>
            </View>
          </BlurView>

          {/* Зона ШІ — залишаємо Blur лише на картці поради */}
          <View style={s.promptTags}>
            {AI_PROMPTS.map((p, i) => (
              <TouchableOpacity
                key={i}
                onPress={() => onAskAI(city, weather, p.text)}
                disabled={aiState.aiLoading}
                activeOpacity={0.75}
                hitSlop={{top: 4, bottom: 4, left: 4, right: 4}}
              >
                <View style={[s.promptTag, isAIRelevant && aiState.activePrompt === p.text && s.promptTagActive]}>
                  <Text style={[s.promptTagText, isAIRelevant && aiState.activePrompt === p.text && s.promptTagTextActive]}>{p.label}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity onPress={() => onAskAI(city, weather, null)} disabled={aiState.aiLoading} activeOpacity={0.85} style={s.aiButtonWrapper}>
            <LinearGradient
              colors={['#c026d3','#7C83FD','#38bdf8']}
              start={{x:0,y:0}} end={{x:1,y:1}}
              style={[s.aiButton, aiState.aiLoading && isAIRelevant && { opacity: 0.6 }]}
            >
              <MaterialCommunityIcons name="robot-happy-outline" size={20} color="#fff" />
              <Text style={s.aiButtonText}>{aiState.aiLoading && isAIRelevant ? 'ШІ аналізує погоду…' : 'Запитати ШІ-асистента'}</Text>
            </LinearGradient>
          </TouchableOpacity>

          {showAdvice && (
            <BlurView intensity={25} tint="dark" style={s.adviceCard}>
              <View style={s.adviceHeader}>
                <MaterialCommunityIcons name="robot-happy-outline" size={18} color="#e879f9" />
                <Text style={s.adviceTitle}>РЕКОМЕНДАЦІЯ ШІ</Text>
              </View>
              {aiState.aiLoading ? (
                <AILoader />
              ) : aiState.aiError ? (
                <Text style={s.aiErrorText}>⚠️ {aiState.aiError}</Text>
              ) : (
                <TypewriterText text={aiState.advice} style={s.adviceText} />
              )}
            </BlurView>
          )}

          {/* Поточні умови — без Blur */}
          <Text style={s.sectionTitle}>ПОТОЧНІ УМОВИ</Text>
          <View style={s.conditionsGrid}>
            {[
              { icon: 'water-outline',   lib: 'ion',  color: '#38bdf8', val: `${weather.humidity}%`,       label: 'Вологість' },
              { icon: 'weather-windy',   lib: 'mat',  color: '#38bdf8', val: formatWindSpeed(weather.windSpeed), label: `Вітер · ${weather.windDir}` },
              { icon: 'sunny-outline',   lib: 'ion',  color: '#fbbf24', val: `${weather.uvIndex}`,         label: `УФ · ${getUVLabel(weather.uvIndex)}` },
              { icon: 'rainy-outline',   lib: 'ion',  color: '#38bdf8', val: `${weather.precipitation} мм`, label: 'Опади' },
              { icon: 'gauge',           lib: 'mat',  color: '#a78bfa', val: `${Math.round(weather.pressure * 0.750062)} мм`, label: 'Тиск (рт.ст.)' },
              { icon: 'air-filter',      lib: 'mat',  color: aqiColor,  val: weather.aqi ?? '—',           label: `AQI · ${getAQILabel(weather.aqi)}`, valueColor: aqiColor },
            ].map((c, i) => {
              const Icon = c.lib === 'ion' ? Ionicons : MaterialCommunityIcons;
              return (
                <View key={i} style={s.condCard}>
                  <Icon name={c.icon} size={20} color={c.color} />
                  <Text style={[s.condValue, c.valueColor && { color: c.valueColor }]}>{c.val}</Text>
                  <Text style={s.condLabel}>{c.label}</Text>
                </View>
              );
            })}
          </View>

          {/* Щогодинний прогноз — залишаємо Blur (прогноз) */}
          <Text style={s.sectionTitle}>ЩОГОДИННИЙ ПРОГНОЗ</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.hourlyContainer} style={{marginBottom: 6}} nestedScrollEnabled={true} scrollEventThrottle={16}>
            {weather.hourly.map((h, i) => (
              <BlurView key={i} intensity={20} tint="dark" style={[s.hourCard, i === 0 && s.hourCardActive]}>
                <Text style={[s.hourTime, i === 0 && { color: '#38bdf8' }]}>{h.time}</Text>
                <Text style={s.hourEmoji}>{getWeatherInfo(h.code).emoji}</Text>
                <Text style={s.hourTemp}>{h.temp}°</Text>
                <View style={s.hourPrecipRow}>
                  <Ionicons name="water" size={10} color="#38bdf8" />
                  <Text style={s.hourPrecip}>{h.precip}%</Text>
                </View>
              </BlurView>
            ))}
          </ScrollView>

          {/* Прогноз на 6 днів — залишаємо Blur (прогноз) */}
          <Text style={s.sectionTitle}>ПРОГНОЗ НА 6 ДНІВ</Text>
          <BlurView intensity={20} tint="dark" style={s.dailyCard}>
            {weather.daily.map((d, i) => (
              <View key={i} style={[s.dailyRow, i < weather.daily.length - 1 && s.dailyRowBorder]}>
                <Text style={s.dailyDay}>{d.day}</Text>
                <Text style={s.dailyEmoji}>{getWeatherInfo(d.code).emoji}</Text>
                <Text style={s.dailyLabel}>{getWeatherInfo(d.code).label}</Text>
                <Text style={s.dailyMax}>{d.max}°</Text>
                <Text style={s.dailyMin}>{d.min}°</Text>
              </View>
            ))}
          </BlurView>

          {/* Активності — без Blur */}
          <Text style={s.sectionTitle}>РЕКОМЕНДОВАНІ АКТИВНОСТІ</Text>
          <View style={s.activitiesCard}>
            {getActivities(weatherType, weather.temperature).map((act, i) => (
              <View key={i} style={[s.activityRow, i > 0 && s.activityBorder]}>
                <MaterialCommunityIcons name={act.icon} size={22} color={act.color} />
                <Text style={s.activityLabel}>{act.label}</Text>
                <View style={[s.activityBadge, { backgroundColor: act.color + '18' }]}>
                  <Text style={[s.activityStatus, { color: act.color }]}>{act.status}</Text>
                </View>
              </View>
            ))}
          </View>
        </Animated.View>
      )}

      <Text style={s.footer}>Data from Open-Meteo · PET-prod · Not for commercial use </Text>
    </ScrollView>
  );
}

// ─── Головний компонент ──────────────────────────────────────────────────────
export default function App() {
  const [onboarded, setOnboarded] = useState(false);
  const [cities, setCities]             = useState(INITIAL_CITIES);
  const [activeCityId, setActiveCityId] = useState('1');
  const [weatherCache, setWeatherCache] = useState({});
  const [refreshing, setRefreshing]     = useState(false);
  const [offline, setOffline]           = useState(false);

  const [searchText, setSearchText]     = useState('');
  const [suggestions, setSuggestions]   = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchHistory, setSearchHistory] = useState([]);
  const searchTimer = useRef(null);
  const blurTimer = useRef(null);

  const [advice, setAdvice]           = useState('');
  const [aiLoading, setAiLoading]     = useState(false);
  const [aiError, setAiError]         = useState('');
  const [aiCityId, setAiCityId]       = useState(null);
  const [aiCachedTemp, setAiCachedTemp] = useState(null);
  const [aiCachedAt, setAiCachedAt]   = useState(null);
  const [activePrompt, setActivePrompt] = useState(null);

  const [cityToDelete, setCityToDelete] = useState(null);

  const pagerRef = useRef(null);
  const visibleIndexRef = useRef(0);

  const activeCity = useMemo(() => cities.find(c => c.id === activeCityId) || cities[0], [cities, activeCityId]);

  // Синхронізація сторінки пейджера з activeCityId, коли зміна прийшла НЕ від свайпу
  useEffect(() => {
    const idx = cities.findIndex(c => c.id === activeCityId);
    if (idx >= 0 && idx !== visibleIndexRef.current) {
      visibleIndexRef.current = idx;
      requestAnimationFrame(() => {
        pagerRef.current?.scrollToIndex({ index: idx, animated: true });
      });
    }
  }, [activeCityId, cities]);

  useEffect(() => {
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
      if (blurTimer.current) clearTimeout(blurTimer.current);
    };
  }, []);

  const loadWeather = useCallback((city, force = false) => {
    if (!city) return;

    setWeatherCache(prev => {
      const currentEntry = prev[city.id];
      if (!force && currentEntry?.data) return prev;
      if (currentEntry?.loading) return prev;

      setTimeout(() => {
        fetchWeather(city.lat, city.lon)
          .then(data => {
            setOffline(false);
            setWeatherCache(p => ({ ...p, [city.id]: { data, loading: false, error: '' } }));
          })
          .catch(e => {
            setWeatherCache(p => {
              const old = p[city.id];
              if (old?.data) {
                setOffline(true);
                return { ...p, [city.id]: { ...old, loading: false } };
              }
              return { ...p, [city.id]: { data: null, loading: false, error: e.message || 'Помилка зв\'язку' } };
            });
          });
      }, 0);

      return { ...prev, [city.id]: { data: currentEntry?.data || null, loading: true, error: '' } };
    });
  }, []);

  useEffect(() => {
    if (!onboarded) return;
    INITIAL_CITIES.forEach(c => loadWeather(c));
  }, [onboarded]);

  useEffect(() => {
    if (!activeCityId) return;
    const currentCity = cities.find(c => c.id === activeCityId);
    if (!currentCity) return;

    if (!weatherCache[activeCityId]?.data && !weatherCache[activeCityId]?.loading) {
      loadWeather(currentCity);
    }

    if (aiCityId !== activeCityId) {
      setAdvice('');
      setAiError('');
      setActivePrompt(null);
    }
  }, [activeCityId]);

  const handlePageScrollEnd = useCallback((e) => {
    const idx = Math.round(e.nativeEvent.contentOffset.x / SW);
    const city = cities[idx];
    if (city) {
      visibleIndexRef.current = idx;
      setActiveCityId(city.id);
    }
  }, [cities]);

  const handleRefresh = useCallback(async (city) => {
    const targetCity = city || activeCity;
    if (!targetCity) return;
    setRefreshing(true);
    try {
      const data = await fetchWeather(targetCity.lat, targetCity.lon);
      setOffline(false);
      setWeatherCache(p => ({ ...p, [targetCity.id]: { data, loading: false, error: '' } }));
      if (aiCityId === targetCity.id) {
        setAdvice(''); setAiError(''); setActivePrompt(null); setAiCityId(null);
      }
    } catch {
      setOffline(true);
    } finally {
      setRefreshing(false);
    }
  }, [activeCity, aiCityId]);

  const requestLocation = useCallback(async () => {
    try {
      const { status: currentStatus } = await Location.getForegroundPermissionsAsync();
      if (currentStatus === 'denied') {
        Alert.alert(
          'Доступ заборонено',
          'Ви відхилили доступ до геолокації. Будь ласка, увімкніть її в системних налаштуваннях вашого пристрою для автоматичного визначення міста.',
          [{ text: 'Добре' }]
        );
        return false;
      }

      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return false;

      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      let cityName = 'Моя локація';
      try {
        const [place] = await Location.reverseGeocodeAsync(loc.coords);
        if (place) cityName = place.city || place.district || place.region || cityName;
      } catch {}

      const geoCity = { id: 'geo', name: cityName, lat: loc.coords.latitude, lon: loc.coords.longitude };
      setCities(prev => prev.find(c => c.id === 'geo') ? prev.map(c => c.id === 'geo' ? geoCity : c) : [geoCity, ...prev]);
      setActiveCityId('geo');
      loadWeather(geoCity, true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      return true;
    } catch { return false; }
  }, [loadWeather]);

  const handleOnboardAllow = useCallback(async () => {
    setOnboarded(true);
    await requestLocation();
  }, [requestLocation]);

  const handleOnboardSkip = useCallback(() => {
    setOnboarded(true);
    INITIAL_CITIES.forEach(c => loadWeather(c));
  }, [loadWeather]);

  const handleSearchChange = useCallback((text) => {
    setSearchText(text);
    setSuggestions([]);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (text.trim().length < 2) {
      setShowDropdown(searchHistory.length > 0);
      return;
    }
    setShowDropdown(true);
    searchTimer.current = setTimeout(async () => {
      setSearchLoading(true);
      const res = await searchCities(text.trim());
      setSuggestions(res);
      setShowDropdown(res.length > 0);
      setSearchLoading(false);
    }, 350);
  }, [searchHistory.length]);

  const handleSearchFocus = useCallback(() => {
    if (blurTimer.current) clearTimeout(blurTimer.current);
    if (searchText.trim().length < 2 && searchHistory.length > 0) {
      setSuggestions([]);
      setShowDropdown(true);
    }
  }, [searchText, searchHistory.length]);

  // Ховаємо дропдаун із невеликою затримкою, щоб встиг спрацювати onPress
  // на елементі списку (клавіатура при цьому НЕ ховається примусово).
  const handleSearchBlur = useCallback(() => {
    blurTimer.current = setTimeout(() => setShowDropdown(false), 150);
  }, []);

  const addToHistory = useCallback((item) => {
    setSearchHistory(prev => {
      const filtered = prev.filter(h => h.name.toLowerCase() !== item.name.toLowerCase());
      return [item, ...filtered].slice(0, MAX_HISTORY);
    });
  }, []);

  const handleSelectSuggestion = useCallback((item) => {
    if (blurTimer.current) clearTimeout(blurTimer.current);
    Keyboard.dismiss();
    setSearchText('');
    setSuggestions([]);
    setShowDropdown(false);
    addToHistory(item);

    const exists = cities.find(c =>
      c.name.toLowerCase() === item.name.toLowerCase() ||
      (Math.abs(c.lat - item.latitude) < 0.05 && Math.abs(c.lon - item.longitude) < 0.05)
    );

    if (exists) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setActiveCityId(exists.id);
      return;
    }

    const newId   = Date.now().toString();
    const newCity = { id: newId, name: item.name, lat: item.latitude, lon: item.longitude };

    setCities(prev => [...prev, newCity]);
    setActiveCityId(newId);
    loadWeather(newCity);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, [cities, loadWeather, addToHistory]);

  const confirmDeleteCity = useCallback(() => {
    if (!cityToDelete) return;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setCities(prev => {
      const next = prev.filter(c => c.id !== cityToDelete);
      if (next.length === 0) return INITIAL_CITIES;
      if (activeCityId === cityToDelete) {
        const removedIdx = prev.findIndex(c => c.id === cityToDelete);
        const nextIdx = Math.max(0, Math.min(removedIdx, next.length - 1));
        setActiveCityId(next[nextIdx].id);
      }
      return next;
    });
    setCityToDelete(null);
  }, [cityToDelete, activeCityId]);

  const handleGetAIAdvice = useCallback(async (city, weather, customPrompt) => {
    if (!weather || !city) return;

    const now = Date.now();
    const tempOk = aiCachedTemp != null && Math.abs(weather.temperature - aiCachedTemp) <= AI_TEMP_DELTA;
    const timeOk = aiCachedAt != null && (now - aiCachedAt) < AI_CACHE_TTL_MS;
    const sameCity = aiCityId === city.id;
    const samePrompt = !customPrompt && !activePrompt;
    if (sameCity && tempOk && timeOk && samePrompt && advice) return;

    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);

    if (GEMINI_API_KEY === 'YOUR_GEMINI_API_KEY_HERE') {
      setAiCityId(city.id);
      setAdvice('Вставте Gemini API ключ у константу GEMINI_API_KEY.');
      return;
    }

    setAiLoading(true); setAiError(''); setAdvice('');
    setActivePrompt(customPrompt || null);
    setAiCityId(city.id);

    try {
      const result = await fetchAIAdvice(weather, city.name, customPrompt);
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setAdvice(result);
      setAiCityId(city.id);
      setAiCachedTemp(weather.temperature);
      setAiCachedAt(Date.now());
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setAiError(e.message);
    } finally {
      setAiLoading(false);
    }
  }, [aiCityId, aiCachedTemp, aiCachedAt, advice, activePrompt]);

  if (!onboarded) {
    return (
      <SafeAreaProvider>
        <OnboardingScreen onAllow={handleOnboardAllow} onSkip={handleOnboardSkip} />
      </SafeAreaProvider>
    );
  }

  const weatherEntry = activeCity ? weatherCache[activeCity.id] : null;
  const weather = weatherEntry?.data;
  const weatherInfo = weather ? getWeatherInfo(weather.weatherCode) : null;
  const weatherType = weatherInfo?.type || 'partly';
  const bgGradient = BG_GRADIENTS[weatherType] || BG_GRADIENTS.partly;
  const blobColors = BLOB_COLORS[weatherType]   || BLOB_COLORS.partly;

  const aiState = { advice, aiLoading, aiError, aiCityId, activePrompt };
  const showHistory = searchText.trim().length < 2;
  const dropdownItems = showHistory ? searchHistory : suggestions;
  const dropdownVisible = showDropdown && dropdownItems.length > 0;

  return (
    <SafeAreaProvider>
      <View style={s.root}>
        <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />
        <LinearGradient colors={bgGradient} style={StyleSheet.absoluteFillObject} />
        <AnimatedBlobs colors={blobColors} />

        {/* ── ЗАКРІПЛЕНИЙ ХЕДЕР ── */}
        <SafeAreaView edges={['top']} style={s.headerSafe}>
          <View style={s.headerInner}>
            <Text style={s.appTitle}>ПОГОДА & ШІ</Text>

            <View style={s.searchWrapper}>
              <BlurView intensity={25} tint="dark" style={s.searchRow}>
                <Ionicons name="search-outline" size={18} color="rgba(255,255,255,0.4)" />
                <TextInput
                  style={s.textInput}
                  placeholder="Додати місто..."
                  placeholderTextColor="rgba(255,255,255,0.3)"
                  value={searchText}
                  onChangeText={handleSearchChange}
                  onFocus={handleSearchFocus}
                  onBlur={handleSearchBlur}
                  returnKeyType="search"
                  onSubmitEditing={() => suggestions.length > 0 && handleSelectSuggestion(suggestions[0])}
                />
                {searchLoading ? (
                  <ActivityIndicator size="small" color="#7C83FD" />
                ) : searchText.length > 0 ? (
                  <TouchableOpacity
                    onPress={() => { setSearchText(''); setSuggestions([]); setShowDropdown(false); }}
                    hitSlop={{top:10,bottom:10,left:10,right:10}}
                  >
                    <Ionicons name="close-circle" size={18} color="rgba(255,255,255,0.3)" />
                  </TouchableOpacity>
                ) : null}
              </BlurView>

              {/* ── Дропдаун ПОШУКУ/ІСТОРІЇ: звичайний absolute View замість Modal,
                     щоб фокус з TextInput НЕ втрачався і клавіатура НЕ ховалась ── */}
              {dropdownVisible && (
                <View style={s.dropdownAbsolute} pointerEvents="box-none">
                  <View style={s.dropdownModal}>
                    {showHistory && dropdownItems.length > 0 && (
                      <View style={s.historyLabelRow}>
                        <Ionicons name="time-outline" size={13} color="rgba(255,255,255,0.5)" />
                        <Text style={s.historyLabel}>НЕЩОДАВНО</Text>
                      </View>
                    )}
                    <ScrollView
                      keyboardShouldPersistTaps="always"
                      style={{ maxHeight: 300 }}
                      showsVerticalScrollIndicator={false}
                    >
                      {dropdownItems.map((item, i) => (
                        <TouchableOpacity
                          key={`${item.name}-${i}`}
                          style={[s.dropdownItem, i < dropdownItems.length - 1 && s.dropdownBorder]}
                          onPress={() => handleSelectSuggestion(item)}
                          activeOpacity={0.7}
                        >
                          <Ionicons name={showHistory ? 'time-outline' : 'location-outline'} size={15} color="#7C83FD" />
                          <View style={{ flex: 1 }}>
                            <Text style={s.dropdownName}>{item.name}</Text>
                            <Text style={s.dropdownCountry}>{[item.admin1, item.country].filter(Boolean).join(', ')}</Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                </View>
              )}
            </View>

            {/* Індикатор сторінок замінює горизонтальні вкладки */}
            <CityIndicator cities={cities} activeId={activeCityId} />
          </View>
        </SafeAreaView>

        {/* Прозорий оверлей для закриття дропдауну тапом поза ним —
            не використовує Modal, тож клавіатура не скидається різко */}
        {dropdownVisible && (
          <Pressable
            style={s.dropdownDismissOverlay}
            onPress={() => { Keyboard.dismiss(); setShowDropdown(false); }}
          />
        )}

        {/* ── ГОРИЗОНТАЛЬНИЙ ПЕЙДЖЕР МІСТ (свайп вліво/вправо) ── */}
        <SafeAreaView edges={['bottom']} style={{ flex: 1 }}>
          <FlatList
            ref={pagerRef}
            data={cities}
            keyExtractor={(c) => c.id}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            getItemLayout={(data, index) => ({ length: SW, offset: SW * index, index })}
            onMomentumScrollEnd={handlePageScrollEnd}
            initialNumToRender={2}
            windowSize={3}
            renderItem={({ item }) => (
              <CityPage
                city={item}
                entry={weatherCache[item.id]}
                isOffline={offline && item.id === activeCityId}
                refreshing={refreshing && item.id === activeCityId}
                onRefresh={handleRefresh}
                aiState={aiState}
                onAskAI={handleGetAIAdvice}
                onDeletePress={(c) => setCityToDelete(c.id)}
              />
            )}
          />

          {/* Кнопки дій під пейджером — тепер контрастні та добре видимі */}
          <View style={s.actionsRow}>
            <TouchableOpacity style={s.actionBtn} onPress={requestLocation} activeOpacity={0.75}>
              <Ionicons name="locate-outline" size={18} color="#dff6ff" />
              <Text style={s.actionBtnText}>Моя геолокація</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.actionBtn} onPress={() => handleRefresh(activeCity)} activeOpacity={0.75}>
              <Ionicons name="refresh-outline" size={18} color="#dff6ff" />
              <Text style={s.actionBtnText}>Оновити дані</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>

        {/* ── ПІДТВЕРДЖЕННЯ ВИДАЛЕННЯ (окрема дія, не пов'язана з полем вводу — Modal тут доречний) ── */}
        <Modal
          transparent
          visible={!!cityToDelete}
          animationType="fade"
          onRequestClose={() => setCityToDelete(null)}
        >
          <TouchableWithoutFeedback onPress={() => setCityToDelete(null)}>
            <View style={s.modalOverlayCenter}>
              <TouchableWithoutFeedback onPress={() => {}}>
                <BlurView intensity={60} tint="dark" style={s.deleteModal}>
                  <Text style={s.deleteTitle}>Видалити місто?</Text>
                  <Text style={s.deleteSubtitle}>
                    {cities.find(c => c.id === cityToDelete)?.name}
                  </Text>
                  <View style={s.deleteActions}>
                    <TouchableOpacity style={s.deleteCancelBtn} onPress={() => setCityToDelete(null)}>
                      <Text style={s.deleteCancelText}>Скасувати</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={s.deleteConfirmBtn} onPress={confirmDeleteCity}>
                      <Text style={s.deleteConfirmText}>Видалити</Text>
                    </TouchableOpacity>
                  </View>
                </BlurView>
              </TouchableWithoutFeedback>
            </View>
          </TouchableWithoutFeedback>
        </Modal>
      </View>
    </SafeAreaProvider>
  );
}

// ─── (Glassmorphism Optimization) ───────────────────────────────────
const GLASS = 'rgba(255,255,255,0.12)';
const MUTED = 'rgba(255,255,255,0.45)';
const TEXT  = '#f0f4ff';

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#050515' },

  headerSafe: { zIndex: 30, backgroundColor: 'transparent' },
  headerInner: { paddingHorizontal: 16, paddingBottom: 10, paddingTop: Platform.OS === 'android' ? 12 : 4 },
  appTitle: { fontSize: 11, fontWeight: '900', color: MUTED, letterSpacing: 5, textAlign: 'center', marginBottom: 12 },

  searchWrapper: { position: 'relative', zIndex: 40 },
  searchRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, borderWidth: 1, borderColor: GLASS, paddingHorizontal: 14, height: 48, gap: 10, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.02)' },
  textInput: { flex: 1, color: TEXT, fontSize: 15, height: 48 },

  // Індикатор сторінок (замінює вкладки)
  indicatorTextRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', marginTop: 12, paddingHorizontal: 4 },
  indicatorItem: { flexDirection: 'row', alignItems: 'center' },
  indicatorCity: { fontSize: 12, color: MUTED, fontWeight: '600', maxWidth: 90 },
  indicatorCityActive: { color: '#38bdf8', fontWeight: '800' },
  indicatorSep: { fontSize: 12, color: 'rgba(255,255,255,0.25)', marginHorizontal: 6 },
  indicatorDotsRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 12 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)' },
  dotActive: { width: 18, backgroundColor: '#38bdf8' },

  // Dropdown — тепер звичайний absolute View, НЕ Modal, з суцільною темною підкладкою
  dropdownAbsolute: {
    position: 'absolute',
    top: 54,
    left: 0,
    right: 0,
    zIndex: 50,
    borderRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 16,
  },
  dropdownModal: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    overflow: 'hidden',
    // Суцільна темна підкладка — прибирає ефект "скло на склі" поверх
    // анімованого кольорового фону, робить список чітко читабельним.
    backgroundColor: 'rgba(6,8,26,0.96)',
  },
  dropdownDismissOverlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    zIndex: 20,
    backgroundColor: 'transparent',
  },
  historyLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  historyLabel: { fontSize: 10, fontWeight: '800', color: 'rgba(255,255,255,0.5)', letterSpacing: 1.5 },
  dropdownItem: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, gap: 12 },
  dropdownBorder: { borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  dropdownName: { fontSize: 15, fontWeight: '600', color: TEXT },
  dropdownCountry: { fontSize: 12, color: MUTED, marginTop: 2 },

  // Контейнер сторінки міста
  container: { flexGrow: 1, paddingHorizontal: 16, paddingBottom: 24, paddingTop: 8 },

  offlineBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: 'rgba(245,158,11,0.35)', marginBottom: 14, backgroundColor: 'rgba(245,158,11,0.08)' },
  offlineText: { color: '#f59e0b', fontSize: 13, flex: 1, fontWeight: '500' },

  errorCard: { borderRadius: 18, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(232,121,249,0.3)', marginVertical: 14, gap: 10, backgroundColor: 'rgba(232,121,249,0.06)' },
  errorText: { color: '#e879f9', fontSize: 14, textAlign: 'center', fontWeight: '500' },

  // Головне погодне вікно (Blur)
  mainCard: { borderRadius: 30, padding: 24, alignItems: 'center', marginBottom: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.01)', shadowColor: '#000', shadowOffset: {width:0,height:12}, shadowOpacity: 0.2, shadowRadius: 16 },
  cardTopBorder: { position: 'absolute', top: 0, left: 0, right: 0, height: 2 },
  menuBtn: { position: 'absolute', top: 14, right: 14, padding: 6, zIndex: 2 },
  weatherEmoji: { fontSize: 72, marginBottom: 4 },
  temperature: { fontSize: 92, fontWeight: '100', color: TEXT, lineHeight: 98, letterSpacing: -3 },
  tempRange: { fontSize: 14, fontWeight: '600', color: TEXT, opacity: 0.7, marginTop: 6 },
  feelsLike: { fontSize: 13, color: '#38bdf8', fontWeight: '500', marginTop: 4 },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 12, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, backgroundColor: 'rgba(56,189,248,0.1)' },
  cityNameMain: { fontSize: 14, fontWeight: '700', color: '#38bdf8', letterSpacing: 0.2 },

  // ШІ Комплекс (Blur лише на картці поради)
  promptTags: { flexDirection: 'row', justifyContent: 'space-between', gap: 6, marginBottom: 10 },
  promptTag: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', backgroundColor: 'rgba(255,255,255,0.04)', alignItems: 'center', justifyContent: 'center', flex: 1 },
  promptTagActive: { borderColor: '#7C83FD', backgroundColor: 'rgba(124,131,253,0.14)' },
  promptTagText: { color: MUTED, fontSize: 11, fontWeight: '600', textAlign: 'center' },
  promptTagTextActive: { color: '#fff' },

  aiButtonWrapper: { marginBottom: 12, borderRadius: 22, shadowColor: '#c026d3', shadowOffset: {width:0,height:4}, shadowOpacity: 0.35, shadowRadius: 12, elevation: 8 },
  aiButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 15, borderRadius: 22 },
  aiButtonText: { color: '#fff', fontSize: 15, fontWeight: '800', letterSpacing: 0.3 },

  adviceCard: { borderRadius: 24, padding: 20, marginBottom: 18, borderWidth: 1, borderColor: 'rgba(232,121,249,0.25)', overflow: 'hidden', backgroundColor: 'rgba(232,121,249,0.02)', shadowColor: '#c026d3', shadowOffset: {width: 0, height: 8}, shadowOpacity: 0.1, shadowRadius: 12 },
  adviceHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  adviceTitle: { fontSize: 11, fontWeight: '900', color: '#e879f9', letterSpacing: 2 },
  adviceText: { fontSize: 15, color: TEXT, lineHeight: 24, fontWeight: '500' },
  aiErrorText: { color: '#e879f9', fontSize: 13, fontWeight: '500' },
  loaderRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  loaderText: { color: MUTED, fontSize: 14, fontWeight: '500', fontStyle: 'italic' },

  sectionTitle: { fontSize: 11, fontWeight: '900', color: MUTED, letterSpacing: 2.5, marginBottom: 12, marginTop: 8, paddingLeft: 2 },

  // Поточні умови — без Blur, легкий фон + бордер
  conditionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 },
  condCard: { width: (SW - 42) / 2, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: GLASS, gap: 3, backgroundColor: 'rgba(255,255,255,0.045)' },
  condValue: { fontSize: 19, fontWeight: '800', color: TEXT, marginTop: 5, letterSpacing: -0.2 },
  condLabel: { fontSize: 12, color: MUTED, fontWeight: '500' },

  // Прогнози (Blur)
  hourlyContainer: { paddingBottom: 2, gap: 8 },
  hourCard: { width: 82, height: 150, borderRadius: 20, paddingVertical: 14, paddingHorizontal: 12,alignItems: 'center',justifyContent: 'space-between',borderWidth: 1,borderColor: GLASS, overflow: 'hidden',},
  hourCardActive: { borderColor: 'rgba(255,255,255,0.4)', backgroundColor: 'rgba(255,255,255,0.14)' },
  hourTime: { fontSize: 11, color: MUTED, fontWeight: '700' },
  hourEmoji: { fontSize: 24 },
  hourTemp: { fontSize: 16, fontWeight: '800', color: TEXT },
  hourPrecipRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  hourPrecip: { fontSize: 11, color: '#38bdf8', fontWeight: '700' },

  dailyCard: { borderRadius: 24, borderWidth: 1, borderColor: GLASS, overflow: 'hidden', marginBottom: 18, backgroundColor: 'rgba(255,255,255,0.01)' },
  dailyRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 14 },
  dailyRowBorder: { borderBottomWidth: 1, borderBottomColor: GLASS },
  dailyDay: { width: 36, fontSize: 14, fontWeight: '800', color: TEXT },
  dailyEmoji: { fontSize: 22, marginHorizontal: 8 },
  dailyLabel: { flex: 1, fontSize: 13, color: MUTED, fontWeight: '600' },
  dailyMax: { fontSize: 14, fontWeight: '800', color: TEXT, marginRight: 10 },
  dailyMin: { fontSize: 14, color: MUTED, fontWeight: '500' },

  // Активності — без Blur
  activitiesCard: { borderRadius: 24, borderWidth: 1, borderColor: GLASS, overflow: 'hidden', marginBottom: 20, backgroundColor: 'rgba(255,255,255,0.03)' },
  activityRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 14, gap: 12 },
  activityBorder: { borderTopWidth: 1, borderTopColor: GLASS },
  activityLabel: { flex: 1, fontSize: 14, color: TEXT, fontWeight: '600' },
  activityBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  activityStatus: { fontSize: 11, fontWeight: '800' },

  // Дії — тепер контрастний кольоровий фон + яскрава рамка + світлий текст
  actionsRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 12, paddingTop: 4 },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    paddingVertical: 14,
    gap: 8,
    backgroundColor: 'rgba(56,189,248,0.18)',
    borderWidth: 1.5,
    borderColor: 'rgba(56,189,248,0.55)',
    shadowColor: '#38bdf8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 0,
  },
  actionBtnText: { color: '#e6f9ff', fontSize: 14, fontWeight: '800' },

  footer: { textAlign: 'center', color: 'rgba(255,255,255,0.18)', fontSize: 10, letterSpacing: 0.5, marginBottom: 10, marginTop: 4 },

  // Онбординг
  onboardingRoot: { flex: 1, backgroundColor: '#0a0a2e' },
  onboardingContent: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 28 },
  onboardingEmoji: { fontSize: 84, marginBottom: 20 },
  onboardingTitle: { fontSize: 28, fontWeight: '900', color: TEXT, textAlign: 'center', marginBottom: 14, letterSpacing: -0.5 },
  onboardingDesc: { fontSize: 15, color: MUTED, textAlign: 'center', lineHeight: 24, marginBottom: 44, fontWeight: '500' },
  onboardingBtnWrapper: { width: '100%', borderRadius: 22, marginBottom: 16, shadowColor: '#7C83FD', shadowOffset: {width:0,height:6}, shadowOpacity: 0.4, shadowRadius: 12, elevation: 8 },
  onboardingBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 16, borderRadius: 22 },
  onboardingBtnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  onboardingSkip: { padding: 12 },
  onboardingSkipText: { color: MUTED, fontSize: 14, fontWeight: '600', decorationLine: 'underline' },

  // Вікно видалення
  deleteModal: { borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', overflow: 'hidden', padding: 24, width: SW - 64, shadowColor: '#000', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.4, shadowRadius: 16, elevation: 12 },
  deleteTitle: { fontSize: 19, fontWeight: '900', color: TEXT, textAlign: 'center', marginBottom: 6 },
  deleteSubtitle: { fontSize: 16, color: '#ef4444', fontWeight: '700', textAlign: 'center', marginBottom: 24 },
  deleteActions: { flexDirection: 'row', gap: 12 },
  deleteCancelBtn: { flex: 1, paddingVertical: 14, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', borderWidth: 1, borderColor: GLASS },
  deleteCancelText: { color: TEXT, opacity: 0.8, fontSize: 14, fontWeight: '700' },
  deleteConfirmBtn: { flex: 1, paddingVertical: 14, borderRadius: 16, backgroundColor: 'rgba(239,68,68,0.15)', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(239,68,68,0.45)' },
  deleteConfirmText: { color: '#ef4444', fontSize: 14, fontWeight: '800' },
});