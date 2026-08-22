import { db, closeDb } from './connection.js';
import { migrate } from './migrate.js';
import { env } from '../config/env.js';

const products = [
  // PUBG Mobile UC Packages
  ['pubg', 'PUBG 60 UC', 'PUBG_60', 15000, 'pubg_60', ['playerId'], 'default', 1],
  ['pubg', 'PUBG 325 UC', 'PUBG_325', 76000, 'pubg_325', ['playerId'], 'default', 2],
  ['pubg', 'PUBG 660 UC', 'PUBG_660', 150000, 'pubg_660', ['playerId'], 'default', 3],
  ['pubg', 'PUBG 1800 UC', 'PUBG_1800', 380000, 'pubg_1800', ['playerId'], 'default', 4],
  ['pubg', 'PUBG 3850 UC', 'PUBG_3850', 780000, 'pubg_3850', ['playerId'], 'default', 5],
  ['pubg', 'PUBG 8100 UC', 'PUBG_8100', 1600000, 'pubg_8100', ['playerId'], 'default', 6],
  
  // MLBB — UZB market (buypin-style lower UZ pricing)
  ['mlbb', 'MLBB 55 Diamonds', 'MLBB_55_UZB', 10400, 'mlbb_55_uzb', ['playerId', 'serverId'], 'uzb', 1],
  ['mlbb', 'MLBB 86 Diamonds', 'MLBB_86_UZB', 16400, 'mlbb_86_uzb', ['playerId', 'serverId'], 'uzb', 2],
  ['mlbb', 'MLBB 165 Diamonds', 'MLBB_165_UZB', 31000, 'mlbb_165_uzb', ['playerId', 'serverId'], 'uzb', 3],
  ['mlbb', 'MLBB 275 Diamonds', 'MLBB_275_UZB', 51500, 'mlbb_275_uzb', ['playerId', 'serverId'], 'uzb', 4],
  ['mlbb', 'MLBB 565 Diamonds', 'MLBB_565_UZB', 103000, 'mlbb_565_uzb', ['playerId', 'serverId'], 'uzb', 5],
  ['mlbb', 'MLBB 880 Diamonds', 'MLBB_880_UZB', 158000, 'mlbb_880_uzb', ['playerId', 'serverId'], 'uzb', 6],
  ['mlbb', 'MLBB 1200 Diamonds', 'MLBB_1200_UZB', 212000, 'mlbb_1200_uzb', ['playerId', 'serverId'], 'uzb', 7],
  ['mlbb', 'MLBB 1750 Diamonds', 'MLBB_1750_UZB', 306000, 'mlbb_1750_uzb', ['playerId', 'serverId'], 'uzb', 8],
  ['mlbb', 'MLBB 2450 Diamonds', 'MLBB_2450_UZB', 424000, 'mlbb_2450_uzb', ['playerId', 'serverId'], 'uzb', 9],
  ['mlbb', 'MLBB 3680 Diamonds', 'MLBB_3680_UZB', 630000, 'mlbb_3680_uzb', ['playerId', 'serverId'], 'uzb', 10],
  ['mlbb', 'MLBB 5000 Diamonds', 'MLBB_5000_UZB', 850000, 'mlbb_5000_uzb', ['playerId', 'serverId'], 'uzb', 11],
  ['mlbb', 'MLBB 7500 Diamonds', 'MLBB_7500_UZB', 1250000, 'mlbb_7500_uzb', ['playerId', 'serverId'], 'uzb', 12],
  ['mlbb', 'MLBB 10000 Diamonds', 'MLBB_10000_UZB', 1650000, 'mlbb_10000_uzb', ['playerId', 'serverId'], 'uzb', 13],
  ['mlbb', 'MLBB 15000 Diamonds', 'MLBB_15000_UZB', 2450000, 'mlbb_15000_uzb', ['playerId', 'serverId'], 'uzb', 14],
  ['mlbb', 'MLBB 20000 Diamonds', 'MLBB_20000_UZB', 3250000, 'mlbb_20000_uzb', ['playerId', 'serverId'], 'uzb', 15],
  ['mlbb', 'MLBB 25000 Diamonds', 'MLBB_25000_UZB', 4050000, 'mlbb_25000_uzb', ['playerId', 'serverId'], 'uzb', 16],
  
  // MLBB — Global market
  ['mlbb', 'MLBB 55 Diamonds', 'MLBB_55_GL', 11200, 'mlbb_55_gl', ['playerId', 'serverId'], 'global', 1],
  ['mlbb', 'MLBB 86 Diamonds', 'MLBB_86_GL', 17800, 'mlbb_86_gl', ['playerId', 'serverId'], 'global', 2],
  ['mlbb', 'MLBB 165 Diamonds', 'MLBB_165_GL', 33500, 'mlbb_165_gl', ['playerId', 'serverId'], 'global', 3],
  ['mlbb', 'MLBB 275 Diamonds', 'MLBB_275_GL', 55800, 'mlbb_275_gl', ['playerId', 'serverId'], 'global', 4],
  ['mlbb', 'MLBB 565 Diamonds', 'MLBB_565_GL', 111500, 'mlbb_565_gl', ['playerId', 'serverId'], 'global', 5],
  ['mlbb', 'MLBB 880 Diamonds', 'MLBB_880_GL', 170000, 'mlbb_880_gl', ['playerId', 'serverId'], 'global', 6],
  ['mlbb', 'MLBB 1200 Diamonds', 'MLBB_1200_GL', 228000, 'mlbb_1200_gl', ['playerId', 'serverId'], 'global', 7],
  ['mlbb', 'MLBB 1750 Diamonds', 'MLBB_1750_GL', 328000, 'mlbb_1750_gl', ['playerId', 'serverId'], 'global', 8],
  ['mlbb', 'MLBB 2450 Diamonds', 'MLBB_2450_GL', 455000, 'mlbb_2450_gl', ['playerId', 'serverId'], 'global', 9],
  ['mlbb', 'MLBB 3680 Diamonds', 'MLBB_3680_GL', 675000, 'mlbb_3680_gl', ['playerId', 'serverId'], 'global', 10],
  ['mlbb', 'MLBB 5000 Diamonds', 'MLBB_5000_GL', 910000, 'mlbb_5000_gl', ['playerId', 'serverId'], 'global', 11],
  ['mlbb', 'MLBB 7500 Diamonds', 'MLBB_7500_GL', 1350000, 'mlbb_7500_gl', ['playerId', 'serverId'], 'global', 12],
  ['mlbb', 'MLBB 10000 Diamonds', 'MLBB_10000_GL', 1780000, 'mlbb_10000_gl', ['playerId', 'serverId'], 'global', 13],
  ['mlbb', 'MLBB 15000 Diamonds', 'MLBB_15000_GL', 2650000, 'mlbb_15000_gl', ['playerId', 'serverId'], 'global', 14],
  ['mlbb', 'MLBB 20000 Diamonds', 'MLBB_20000_GL', 3500000, 'mlbb_20000_gl', ['playerId', 'serverId'], 'global', 15],
  ['mlbb', 'MLBB 25000 Diamonds', 'MLBB_25000_GL', 4350000, 'mlbb_25000_gl', ['playerId', 'serverId'], 'global', 16],
  
  // MLBB — PH market (optional price list)
  ['mlbb', 'MLBB 86 Diamonds', 'MLBB_86_PH', 17200, 'mlbb_86_ph', ['playerId', 'serverId'], 'ph', 2],
  ['mlbb', 'MLBB 165 Diamonds', 'MLBB_165_PH', 32400, 'mlbb_165_ph', ['playerId', 'serverId'], 'ph', 3],
  ['mlbb', 'MLBB 275 Diamonds', 'MLBB_275_PH', 54000, 'mlbb_275_ph', ['playerId', 'serverId'], 'ph', 4],
  ['mlbb', 'MLBB 565 Diamonds', 'MLBB_565_PH', 108000, 'mlbb_565_ph', ['playerId', 'serverId'], 'ph', 5],
  ['mlbb', 'MLBB 880 Diamonds', 'MLBB_880_PH', 165000, 'mlbb_880_ph', ['playerId', 'serverId'], 'ph', 6],
  ['mlbb', 'MLBB 1200 Diamonds', 'MLBB_1200_PH', 222000, 'mlbb_1200_ph', ['playerId', 'serverId'], 'ph', 7],
  ['mlbb', 'MLBB 1750 Diamonds', 'MLBB_1750_PH', 318000, 'mlbb_1750_ph', ['playerId', 'serverId'], 'ph', 8],
  ['mlbb', 'MLBB 2450 Diamonds', 'MLBB_2450_PH', 442000, 'mlbb_2450_ph', ['playerId', 'serverId'], 'ph', 9],
  ['mlbb', 'MLBB 3680 Diamonds', 'MLBB_3680_PH', 657000, 'mlbb_3680_ph', ['playerId', 'serverId'], 'ph', 10],
  ['mlbb', 'MLBB 5000 Diamonds', 'MLBB_5000_PH', 885000, 'mlbb_5000_ph', ['playerId', 'serverId'], 'ph', 11],
  ['mlbb', 'MLBB 7500 Diamonds', 'MLBB_7500_PH', 1310000, 'mlbb_7500_ph', ['playerId', 'serverId'], 'ph', 12],
  ['mlbb', 'MLBB 10000 Diamonds', 'MLBB_10000_PH', 1730000, 'mlbb_10000_ph', ['playerId', 'serverId'], 'ph', 13],
  ['mlbb', 'MLBB 15000 Diamonds', 'MLBB_15000_PH', 2570000, 'mlbb_15000_ph', ['playerId', 'serverId'], 'ph', 14],
  ['mlbb', 'MLBB 20000 Diamonds', 'MLBB_20000_PH', 3400000, 'mlbb_20000_ph', ['playerId', 'serverId'], 'ph', 15],
  ['mlbb', 'MLBB 25000 Diamonds', 'MLBB_25000_PH', 4230000, 'mlbb_25000_ph', ['playerId', 'serverId'], 'ph', 16],

  // MLBB — RU market (Russia pricing)
  ['mlbb', 'MLBB 86 Diamonds', 'MLBB_86_RU', 18500, 'mlbb_86_ru', ['playerId', 'serverId'], 'ru', 2],
  ['mlbb', 'MLBB 165 Diamonds', 'MLBB_165_RU', 34800, 'mlbb_165_ru', ['playerId', 'serverId'], 'ru', 3],
  ['mlbb', 'MLBB 275 Diamonds', 'MLBB_275_RU', 58000, 'mlbb_275_ru', ['playerId', 'serverId'], 'ru', 4],
  ['mlbb', 'MLBB 565 Diamonds', 'MLBB_565_RU', 116000, 'mlbb_565_ru', ['playerId', 'serverId'], 'ru', 5],
  ['mlbb', 'MLBB 880 Diamonds', 'MLBB_880	RU', 177000, 'mlbb_880_ru', ['playerId', 'serverId'], 'ru', 6],
  ['mlbb', 'MLBB 1200 Diamonds', 'MLBB_1200_RU', 238000, 'mlbb_1200_ru', ['playerId', 'serverId'], 'ru', 7],
  ['mlbb', 'MLBB 1750 Diamonds', 'MLBB_1750_RU', 341000, 'mlbb_1750_ru', ['playerId', 'serverId'], 'ru', 8],
  ['mlbb', 'MLBB 2450 Diamonds', 'MLBB_2450_RU', 474000, 'mlbb_2450_ru', ['playerId', 'serverId'], 'ru', 9],
  ['mlbb', 'MLBB 3680 Diamonds', 'MLBB_3680_RU', 705000, 'mlbb_3680_ru', ['playerId', 'serverId'], 'ru', 10],
  ['mlbb', 'MLBB 5000 Diamonds', 'MLBB_5000_RU', 950000, 'mlbb_5000_ru', ['playerId', 'serverId'], 'ru', 11],
  ['mlbb', 'MLBB 7500 Diamonds', 'MLBB_7500_RU', 1400000, 'mlbb_7500_ru', ['playerId', 'serverId'], 'ru', 12],
  ['mlbb', 'MLBB 10000 Diamonds', 'MLBB_10000_RU', 1850000, 'mlbb_10000_ru', ['playerId', 'serverId'], 'ru', 13],
  ['mlbb', 'MLBB 15000 Diamonds', 'MLBB_15000_RU', 2750000, 'mlbb_15000_ru', ['playerId', 'serverId'], 'ru', 14],
  ['mlbb', 'MLBB 20000 Diamonds', 'MLBB_20000_RU', 3650000, 'mlbb_20000_ru', ['playerId', 'serverId'], 'ru', 15],
  ['mlbb', 'MLBB 25000 Diamonds', 'MLBB_25000_RU', 4550000, 'mlbb_25000_ru', ['playerId', 'serverId'], 'ru', 16],

  // MLBB — TR market (Turkey pricing)
  ['mlbb', 'MLBB 86 Diamonds', 'MLBB_86_TR', 18000, 'mlbb_86_tr', ['playerId', 'serverId'], 'tr', 2],
  ['mlbb', 'MLBB 165 Diamonds', 'MLBB_165_TR', 33800, 'mlbb_165_tr', ['playerId', 'serverId'], 'tr', 3],
  ['mlbb', 'MLBB 275 Diamonds', 'MLBB_275_TR', 56500, 'mlbb_275_tr', ['playerId', 'serverId'], 'tr', 4],
  ['mlbb', 'MLBB 565 Diamonds', 'MLBB_565_TR', 113000, 'mlbb_565_tr', ['playerId', 'serverId'], 'tr', 5],
  ['mlbb', 'MLBB 880 Diamonds', 'MLBB_880_TR', 172000, 'mlbb_880_tr', ['playerId', 'serverId'], 'tr', 6],
  ['mlbb', 'MLBB 1200 Diamonds', 'MLBB_1200_TR', 231000, 'mlbb_1200_tr', ['playerId', 'serverId'], 'tr', 7],
  ['mlbb', 'MLBB 1750 Diamonds', 'MLBB_1750_TR', 331000, 'mlbb_1750_tr', ['playerId', 'serverId'], 'tr', 8],
  ['mlbb', 'MLBB 2450 Diamonds', 'MLBB_2450_TR', 460000, 'mlbb_2450_tr', ['playerId', 'serverId'], 'tr', 9],
  ['mlbb', 'MLBB 3680 Diamonds', 'MLBB_3680_TR', 685000, 'mlbb_3680_tr', ['playerId', 'serverId'], 'tr', 10],
  ['mlbb', 'MLBB 5000 Diamonds', 'MLBB_5000_TR', 925000, 'mlbb_5000_tr', ['playerId', 'serverId'], 'tr', 11],
  ['mlbb', 'MLBB 7500 Diamonds', 'MLBB_7500_TR', 1365000, 'mlbb_7500_tr', ['playerId', 'serverId'], 'tr', 12],
  ['mlbb', 'MLBB 10000 Diamonds', 'MLBB_10000_TR', 1800000, 'mlbb_10000_tr', ['playerId', 'serverId'], 'tr', 13],
  ['mlbb', 'MLBB 15000 Diamonds', 'MLBB_15000_TR', 2675000, 'mlbb_15000_tr', ['playerId', 'serverId'], 'tr', 14],
  ['mlbb', 'MLBB 20000 Diamonds', 'MLBB_20000_TR', 3530000, 'mlbb_20000_tr', ['playerId', 'serverId'], 'tr', 15],
  ['mlbb', 'MLBB 25000 Diamonds', 'MLBB_25000_TR', 4380000, 'mlbb_25000_tr', ['playerId', 'serverId'], 'tr', 16],

  // MLBB — ID market (Indonesia pricing)
  ['mlbb', 'MLBB 86 Diamonds', 'MLBB_86_ID', 17500, 'mlbb_86_id', ['playerId', 'serverId'], 'id', 2],
  ['mlbb', 'MLBB 165 Diamonds', 'MLBB_165_ID', 33000, 'mlbb_165_id', ['playerId', 'serverId'], 'id', 3],
  ['mlbb', 'MLBB 275 Diamonds', 'MLBB_275_ID', 55000, 'mlbb_275_id', ['playerId', 'serverId'], 'id', 4],
  ['mlbb', 'MLBB 565 Diamonds', 'MLBB_565_ID', 110000, 'mlbb_565_id', ['playerId', 'serverId'], 'id', 5],
  ['mlbb', 'MLBB 880 Diamonds', 'MLBB_880_ID', 168000, 'mlbb_880_id', ['playerId', 'serverId'], 'id', 6],
  ['mlbb', 'MLBB 1200 Diamonds', 'MLBB_1200_ID', 226000, 'mlbb_1200_id', ['playerId', 'serverId'], 'id', 7],
  ['mlbb', 'MLBB 1750 Diamonds', 'MLBB_1750_ID', 324000, 'mlbb_1750_id', ['playerId', 'serverId'], 'id', 8],
  ['mlbb', 'MLBB 2450 Diamonds', 'MLBB_2450_ID', 450000, 'mlbb_2450_id', ['playerId', 'serverId'], 'id', 9],
  ['mlbb', 'MLBB 3680 Diamonds', 'MLBB_3680_ID', 670000, 'mlbb_3680_id', ['playerId', 'serverId'], 'id', 10],
  ['mlbb', 'MLBB 5000 Diamonds', 'MLBB_5000_ID', 905000, 'mlbb_5000_id', ['playerId', 'serverId'], 'id', 11],
  ['mlbb', 'MLBB 7500 Diamonds', 'MLBB_7500_ID', 1335000, 'mlbb_7500_id', ['playerId', 'serverId'], 'id', 12],
  ['mlbb', 'MLBB 10000 Diamonds', 'MLBB_10000_ID', 1760000, 'mlbb_10000_id', ['playerId', 'serverId'], 'id', 13],
  ['mlbb', 'MLBB 15000 Diamonds', 'MLBB_15000_ID', 2625000, 'mlbb_15000_id', ['playerId', 'serverId'], 'id', 14],
  ['mlbb', 'MLBB 20000 Diamonds', 'MLBB_20000_ID', 3470000, 'mlbb_20000_id', ['playerId', 'serverId'], 'id', 15],
  ['mlbb', 'MLBB 25000 Diamonds', 'MLBB_25000_ID', 4310000, 'mlbb_25000_id', ['playerId', 'serverId'], 'id', 16],

  // MLBB — SG market (Singapore pricing)
  ['mlbb', 'MLBB 86 Diamonds', 'MLBB_86_SG', 19000, 'mlbb_86_sg', ['playerId', 'serverId'], 'sg', 2],
  ['mlbb', 'MLBB 165 Diamonds', 'MLBB_165_SG', 35800, 'mlbb_165_sg', ['playerId', 'serverId'], 'sg', 3],
  ['mlbb', 'MLBB 275 Diamonds', 'MLBB_275_SG', 59500, 'mlbb_275_sg', ['playerId', 'serverId'], 'sg', 4],
  ['mlbb', 'MLBB 565 Diamonds', 'MLBB_565_SG', 119000, 'mlbb_565_sg', ['playerId', 'serverId'], 'sg', 5],
  ['mlbb', 'MLBB 880 Diamonds', 'MLBB_880_SG', 182000, 'mlbb_880_sg', ['playerId', 'serverId'], 'sg', 6],
  ['mlbb', 'MLBB 1200 Diamonds', 'MLBB_1200_SG', 244000, 'mlbb_1200_sg', ['playerId', 'serverId'], 'sg', 7],
  ['mlbb', 'MLBB 1750 Diamonds', 'MLBB_1750_SG', 350000, 'mlbb_1750_sg', ['playerId', 'serverId'], 'sg', 8],
  ['mlbb', 'MLBB 2450 Diamonds', 'MLBB_2450_SG', 486000, 'mlbb_2450_sg', ['playerId', 'serverId'], 'sg', 9],
  ['mlbb', 'MLBB 3680 Diamonds', 'MLBB_3680_SG', 724000, 'mlbb_3680_sg', ['playerId', 'serverId'], 'sg', 10],
  ['mlbb', 'MLBB 5000 Diamonds', 'MLBB_5000_SG', 980000, 'mlbb_5000_sg', ['playerId', 'serverId'], 'sg', 11],
  ['mlbb', 'MLBB 7500 Diamonds', 'MLBB_7500_SG', 1445000, 'mlbb_7500_sg', ['playerId', 'serverId'], 'sg', 12],
  ['mlbb', 'MLBB 10000 Diamonds', 'MLBB_10000_SG', 1905000, 'mlbb_10000_sg', ['playerId', 'serverId'], 'sg', 13],
  ['mlbb', 'MLBB 15000 Diamonds', 'MLBB_15000_SG', 2835000, 'mlbb_15000_sg', ['playerId', 'serverId'], 'sg', 14],
  ['mlbb', 'MLBB 20000 Diamonds', 'MLBB_20000_SG', 3750000, 'mlbb_20000_sg', ['playerId', 'serverId'], 'sg', 15],
  ['mlbb', 'MLBB 25000 Diamonds', 'MLBB_25000_SG', 4660000, 'mlbb_25000_sg', ['playerId', 'serverId'], 'sg', 16],

  // MLBB — MY market (Malaysia pricing)
  ['mlbb', 'MLBB 86 Diamonds', 'MLBB_86_MY', 17800, 'mlbb_86_my', ['playerId', 'serverId'], 'my', 2],
  ['mlbb', 'MLBB 165 Diamonds', 'MLBB_165_MY', 33600, 'mlbb_165_my', ['playerId', 'serverId'], 'my', 3],
  ['mlbb', 'MLBB 275 Diamonds', 'MLBB_275_MY', 56000, 'mlbb_275_my', ['playerId', 'serverId'], 'my', 4],
  ['mlbb', 'MLBB 565 Diamonds', 'MLBB_565_MY', 112000, 'mlbb_565_my', ['playerId', 'serverId'], 'my', 5],
  ['mlbb', 'MLBB 880 Diamonds', 'MLBB_880_MY', 171000, 'mlbb_880_my', ['playerId', 'serverId'], 'my', 6],
  ['mlbb', 'MLBB 1200 Diamonds', 'MLBB_1200_MY', 229000, 'mlbb_1200_my', ['playerId', 'serverId'], 'my', 7],
  ['mlbb', 'MLBB 1750 Diamonds', 'MLBB_1750_MY', 328000, 'mlbb_1750_my', ['playerId', 'serverId'], 'my', 8],
  ['mlbb', 'MLBB 2450 Diamonds', 'MLBB_2450_MY', 456000, 'mlbb_2450_my', ['playerId', 'serverId'], 'my', 9],
  ['mlbb', 'MLBB 3680 Diamonds', 'MLBB_3680_MY', 678000, 'mlbb_3680_my', ['playerId', 'serverId'], 'my', 10],
  ['mlbb', 'MLBB 5000 Diamonds', 'MLBB_5000_MY', 915000, 'mlbb_5000_my', ['playerId', 'serverId'], 'my', 11],
  ['mlbb', 'MLBB 7500 Diamonds', 'MLBB_7500_MY', 1350000, 'mlbb_7500_my', ['playerId', 'serverId'], 'my', 12],
  ['mlbb', 'MLBB 10000 Diamonds', 'MLBB_10000_MY', 1780000, 'mlbb_10000_my', ['playerId', 'serverId'], 'my', 13],
  ['mlbb', 'MLBB 15000 Diamonds', 'MLBB_15000_MY', 2650000, 'mlbb_15000_my', ['playerId', 'serverId'], 'my', 14],
  ['mlbb', 'MLBB 20000 Diamonds', 'MLBB_20000_MY', 3505000, 'mlbb_20000_my', ['playerId', 'serverId'], 'my', 15],
  ['mlbb', 'MLBB 25000 Diamonds', 'MLBB_25000_MY', 4360000, 'mlbb_25000_my', ['playerId', 'serverId'], 'my', 16],
  
  // Free Fire Diamonds
  ['freefire', 'Free Fire 100 Diamonds', 'FF_100', 14000, 'ff_100', ['playerId'], 'default', 1],
  ['freefire', 'Free Fire 310 Diamonds', 'FF_310', 42000, 'ff_310', ['playerId'], 'default', 2],
  ['freefire', 'Free Fire 520 Diamonds', 'FF_520', 68000, 'ff_520', ['playerId'], 'default', 3],
  ['freefire', 'Free Fire 1060 Diamonds', 'FF_1060', 135000, 'ff_1060', ['playerId'], 'default', 4],
  ['freefire', 'Free Fire 2180 Diamonds', 'FF_2180', 270000, 'ff_2180', ['playerId'], 'default', 5],
  ['freefire', 'Free Fire 5600 Diamonds', 'FF_5600', 680000, 'ff_5600', ['playerId'], 'default', 6],
  
  // Telegram Stars
  ['stars', 'Telegram Stars 100', 'TG_STARS_100', 18000, 'stars_100', ['telegramUsername'], 'default', 1],
  ['stars', 'Telegram Stars 250', 'TG_STARS_250', 43000, 'stars_250', ['telegramUsername'], 'default', 2],
  ['stars', 'Telegram Stars 500', 'TG_STARS_500', 85000, 'stars_500', ['telegramUsername'], 'default', 3],
  ['stars', 'Telegram Stars 1000', 'TG_STARS_1000', 165000, 'stars_1000', ['telegramUsername'], 'default', 4],
  ['stars', 'Telegram Stars 2500', 'TG_STARS_2500', 400000, 'stars_2500', ['telegramUsername'], 'default', 5],
  
  // Telegram Premium
  ['premium', 'Telegram Premium 1 Month', 'TG_PREMIUM_1M', 65000, 'premium_1m', ['telegramUsername'], 'default', 1],
  ['premium', 'Telegram Premium 3 Months', 'TG_PREMIUM_3M', 185000, 'premium_3m', ['telegramUsername'], 'default', 2],
  ['premium', 'Telegram Premium 6 Months', 'TG_PREMIUM_6M', 350000, 'premium_6m', ['telegramUsername'], 'default', 3],
  ['premium', 'Telegram Premium 12 Months', 'TG_PREMIUM_12M', 650000, 'premium_12m', ['telegramUsername'], 'default', 4],
  
  // Standoff 2 Gold
  ['standoff2', 'Standoff 2 100 Gold', 'SO2_GOLD_100', 15000, 'so2_gold_100', ['playerId'], 'default', 1],
  ['standoff2', 'Standoff 2 500 Gold', 'SO2_GOLD_500', 70000, 'so2_gold_500', ['playerId'], 'default', 2],
  ['standoff2', 'Standoff 2 1000 Gold', 'SO2_GOLD_1000', 135000, 'so2_gold_1000', ['playerId'], 'default', 3],
  ['standoff2', 'Standoff 2 2500 Gold', 'SO2_GOLD_2500', 320000, 'so2_gold_2500', ['playerId'], 'default', 4],
  ['standoff2', 'Standoff 2 5000 Gold', 'SO2_GOLD_5000', 600000, 'so2_gold_5000', ['playerId'], 'default', 5]
];

export async function seed() {
  await migrate();

  for (const [category, name, sku, price, externalProductId, fields, market, sortOrder] of products) {
    const existing = await db('products').where({ sku }).first();
    const payload = {
      category,
      name,
      sku,
      price,
      currency: env.currency,
      external_product_id: externalProductId,
      fields_json: JSON.stringify(fields),
      market,
      sort_order: sortOrder,
      active: true,
      updated_at: db.fn.now()
    };

    if (existing) {
      await db('products').where({ id: existing.id }).update(payload);
    } else {
      await db('products').insert(payload);
    }
  }

  // Deactivate old MLBB SKUs without market suffix
  await db('products')
    .where({ category: 'mlbb' })
    .whereIn('sku', ['MLBB_86', 'MLBB_172'])
    .update({ active: false, updated_at: db.fn.now() });
}

if (process.argv[1]?.endsWith('seed.js')) {
  seed()
    .then(() => {
      console.log('Seed data inserted');
      return closeDb();
    })
    .catch(async (error) => {
      console.error(error);
      await closeDb();
      process.exit(1);
    });
}
