// Node --import preload for the built CLI only. Exercise Axios' real Node
// adapter down to the transport boundary, with no sockets or DNS.
import https from 'node:https';
import { gzipSync } from 'node:zlib';
import net from 'node:net';
import { Readable, Writable } from 'node:stream';

function fail() {
  process.stderr.write('Unexpected transport request.\n');
  process.exit(90);
}
net.Socket.prototype.connect = fail;
const identity = { id: 42, username: 'Fixture' };
const course = {
  id: 'course-a',
  fromLanguage: 'zh',
  learningLanguage: 'en',
  title: 'English',
  subject: 'language',
  xp: 0,
};
const now = Math.floor(Date.now() / 1000);
const midnight = now - ((now + 28800) % 86400);
const skillsMask =
  'currentCourse{learningLanguage,fromLanguage,skills{id,name,finishedLevels,finishedLessons,levels}}';
const routes = {
  '/users/42/streak-goal-current': {
    hasActiveGoal: true,
    streakGoal: {
      userId: '42',
      lastCompleteGoal: 0,
      nextSelectedGoal: { length: 2, dayInterval: 2, tier: 0 },
      checkpoints: [],
    },
  },
  '/2023-05-23/shop-items': {
    shopItems: [
      {
        id: 'sample',
        name: 'Sample',
        type: 'type',
        price: 0,
        currencyType: 'ABC',
        lastPurchaseDate: 'hidden',
      },
      { id: 'second', name: '', type: 'type', price: 1, currencyType: 'ABC' },
    ],
  },
  '/2017-06-30/friends/users/42/following?pageSize=5&viewerId=42': {
    following: {
      users: [
        {
          userId: 123,
          username: 'sample',
          displayName: 'Sample',
          totalXp: 0,
          userScore: { unknown: 'hidden' },
        },
      ],
      totalUsers: 2,
      cursor: 'hidden',
    },
  },
};
const fixtures = {
  'animationEnabled,enableMicrophone,enableSoundEffects,enableSpeaker,emailWeeklyProgressReport,emailWeeklyReport':
    {
      animationEnabled: false,
      enableMicrophone: true,
      enableSoundEffects: false,
      enableSpeaker: true,
      emailWeeklyProgressReport: false,
      emailWeeklyReport: true,
      email: 'hidden',
    },

  'currentCourse{learningLanguage,fromLanguage,pathSectioned{index,debugName,completedUnits,totalUnits,type,units{unitIndex,teachingObjective}}}':
    {
      currentCourse: {
        learningLanguage: 'en',
        fromLanguage: 'zh',
        pathSectioned: [
          {
            index: 7,
            debugName: 'First',
            type: 'regular',
            completedUnits: 0,
            totalUnits: 1,
            units: [{ unitIndex: 3, teachingObjective: null }],
          },
        ],
      },
    },
  [skillsMask]: {
    currentCourse: {
      learningLanguage: 'en',
      fromLanguage: 'zh',
      skills: [
        [
          {
            id: 's',
            name: 'Sample',
            finishedLevels: 1,
            finishedLessons: 2,
            levels: 3,
          },
        ],
      ],
    },
  },
  'gems,lingots': { gems: 0, lingots: 4 },
  'currentCourseId,learningLanguage,fromLanguage,totalXp': {
    currentCourseId: course.id,
    learningLanguage: 'en',
    fromLanguage: 'zh',
    totalXp: 120,
  },
  'courses,currentCourseId': {
    currentCourseId: course.id,
    courses: [course, { id: 'course-b', subject: 'math', xp: 120 }],
  },
  'streak,streakData{currentStreak,longestStreak,previousStreak}': {
    streak: 0,
    streakData: {
      currentStreak: {
        length: 0,
        startDate: '2026-01-01',
        endDate: '2026-01-01',
      },
    },
  },
  'xpGoal,xpGains': {
    xpGoal: 20,
    xpGains: [
      { time: midnight - 1, xp: 50 },
      { time: midnight, xp: 7 },
      { time: midnight + 86400, xp: 90 },
    ],
  },
  health: { health: { hearts: 0, maxHearts: 5, healthEnabled: false } },
};

let requests = 0;
const { EXPECT_REQUESTS, SCENARIO } = process.env;
process.on('exit', () => {
  if (EXPECT_REQUESTS !== undefined && requests !== Number(EXPECT_REQUESTS)) {
    process.exitCode = 91;
  }
});
https.request = (options, respond) => {
  requests++;
  const { headers, hostname, path, method, protocol } = options;
  if (
    protocol !== 'https:' ||
    method !== 'GET' ||
    options.port ||
    headers.Authorization !== 'Bearer ' + process.env.DUOLINGO_JWT ||
    headers.Cookie
  )
    fail();

  let data = { ...identity };
  if (SCENARIO?.startsWith('global')) {
    if (hostname !== 'www.duolingo.com' || path !== '/users/fixture') fail();
  } else if (Object.hasOwn(routes, path)) {
    if (
      hostname !== 'www.duolingo.cn' ||
      headers.Origin !== 'https://www.duolingo.cn'
    )
      fail();
    data = routes[path];
  } else if (path.includes('/xp_summaries')) {
    if (
      hostname !== 'www.duolingo.cn' ||
      path !==
        '/2023-05-23/users/42/xp_summaries?startDate=' + process.env.START_DATE
    )
      fail();
    data = {
      summaries: [
        {
          userId: 42,
          date: now,
          gainedXp: 0,
          dailyGoalXp: null,
          numSessions: 0,
          totalSessionTime: null,
        },
      ],
    };
  } else {
    const version = decodeURIComponent(path).endsWith(skillsMask)
      ? '2017-06-30'
      : '2023-05-23';
    const prefix = `/${version}/users/42?fields=id,username,`;
    const fields = decodeURIComponent(path.slice(prefix.length));
    if (
      hostname !== 'www.duolingo.cn' ||
      !path.startsWith(prefix) ||
      !Object.hasOwn(fixtures, fields) ||
      headers.Origin !== 'https://www.duolingo.cn' ||
      headers.Accept !== 'application/json; charset=UTF-8' ||
      headers['X-Requested-With'] !== 'XMLHttpRequest' ||
      !headers['User-Agent'].includes('Firefox/')
    )
      fail();
    Object.assign(data, fixtures[fields]);
  }

  const req = new Writable({
    write: fail,
    final(done) {
      if (SCENARIO === 'timeout') return;
      const statusCode =
        {
          throttled: 429,
          redirect: 302,
          'global-redirect': 307,
          'global-throttled': 429,
          'global-long-wait': 503,
          unauthorized: 401,
          failure: 503,
        }[SCENARIO] ?? 200;
      if (SCENARIO === 'no-id') delete data.id;
      if (SCENARIO === 'no-name') delete data.username;
      if (SCENARIO === 'html') data = '<html></html>';
      if (SCENARIO === 'no-title') delete course.title;
      if (SCENARIO === 'no-xp') delete course.xp;
      if (SCENARIO === 'no-language') delete course.learningLanguage;
      if (SCENARIO === 'milliseconds') data.xpGains[0].time = Date.now();
      if (SCENARIO === 'bad-hearts') data.health.hearts = '0';
      if (SCENARIO === 'wrong-id') data.id++;
      if (SCENARIO === 'wrong-name') data.username = 'different';
      if (SCENARIO === 'oversized' || SCENARIO === 'gzip')
        data.padding = 'x'.repeat(
          path.includes('/xp_summaries') ? 65536 : 2097152,
        );
      if (SCENARIO === 'missing') data = identity;
      if (statusCode !== 200) data = { echo: headers.Authorization };
      const bytes = Buffer.from(JSON.stringify(data));
      const res = Readable.from([
        SCENARIO === 'gzip' ? gzipSync(bytes) : bytes,
      ]);
      Object.assign(res, {
        statusCode,
        headers: {
          ...(SCENARIO === 'gzip' ? { 'content-encoding': 'gzip' } : {}),
          location: 'https://redirect.invalid/',
          'retry-after': SCENARIO === 'global-long-wait' ? '60' : '0',
        },
      });
      respond(res);
      done();
    },
  });
  req.setTimeout = (ms, onTimeout) => {
    if (ms !== 10000) fail();
    if (SCENARIO === 'timeout') queueMicrotask(onTimeout);
    return req;
  };
  return req;
};
