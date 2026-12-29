import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { db } from '../db/connection.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_START_IMAGE = path.join(__dirname, '..', '..', 'public', 'img', 'moki-start.jpg');

/**
 * Start flow module
 * Handles the /start command with configurable image, welcome message, and action buttons
 */

/**
 * Gets the start flow configuration from database
 * Falls back to environment variables if database is not configured
 * @returns {Promise<Object>} Start flow configuration
 */
async function getStartConfig() {
  try {
    const config = await db('start_config').first();
    if (config) {
      console.log('Loaded start config from database:', config);
      const imageUrl = config.image_url && config.image_url.trim() !== '' ? config.image_url : null;
      return {
        imageUrl: imageUrl,
        welcomeText: config.welcome_text || env.startFlow.welcomeText,
        channelUrl: config.channel_url || env.startFlow.channelUrl || 'https://t.me/mokiappshop',
        channelButtonText: config.channel_button_text || env.startFlow.channelButtonText,
        primaryButtonText: config.primary_button_text || env.startFlow.primaryButtonText
      };
    }
  } catch (error) {
    console.warn('Failed to load start config from database, using environment variables:', error.message);
  }
  
  // Fallback to environment variables
  console.log('Using environment variables for start config');
  return env.startFlow;
}

/**
 * Creates the start message keyboard with primary and secondary buttons
 * @param {string} webAppUrl - The Mini App URL
 * @param {Object} config - Start flow configuration
 * @returns {Object} Telegram inline keyboard
 */
export function createStartKeyboard(_webAppUrl, config) {
  const keyboard = [];

  // Primary button - triggers one-time magic link generation in chat
  keyboard.push([{
    text: config.primaryButtonText || '🛍 Xaridni boshlash',
    callback_data: 'auth:magic_login'
  }]);
  
  // Secondary row - channel and support buttons
  const secondaryRow = [];
  
  if (config.channelUrl) {
    secondaryRow.push({
      text: config.channelButtonText || '📢 Kanalimiz',
      url: config.channelUrl
    });
  }
  
  // Add Support button using admin username or a default
  const supportUsername = env.adminUsername || 'admin';
  secondaryRow.push({
    text: '👨‍💻 Support',
    url: `https://t.me/${supportUsername}`
  });
  
  if (secondaryRow.length > 0) {
    keyboard.push(secondaryRow);
  }
  
  return { inline_keyboard: keyboard };
}

function formatWelcomeText(template, ctx) {
  const rawName = [ctx?.from?.first_name, ctx?.from?.last_name].filter(Boolean).join(' ')
    || ctx?.from?.username
    || 'Foydalanuvchi';
  const safeName = String(rawName)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return String(template || '').replace(/\{name\}/g, safeName);
}

/**
 * Sends the start message with image and welcome text
 * @param {Object} ctx - Telegraf context
 * @param {string} webAppUrl - Deprecated Mini App URL (kept for signature compatibility)
 * @returns {Promise<void>}
 */
export async function sendStartMessage(ctx, webAppUrl) {
  try {
    const config = await getStartConfig();
    const { imageUrl } = config;
    const welcomeText = formatWelcomeText(config.welcomeText, ctx);
    
    console.log('Sending start message with config:', { imageUrl, welcomeText });
    
    if (imageUrl && imageUrl.trim() !== '') {
      let photoSource = imageUrl;
      if (imageUrl.startsWith('/img/')) {
        const resolved = path.join(__dirname, '..', '..', 'public', imageUrl.replace(/^\/+/, ''));
        if (fs.existsSync(resolved)) {
          photoSource = { source: resolved };
        }
      }
      await ctx.replyWithPhoto(
        photoSource,
        {
          caption: welcomeText,
          parse_mode: 'HTML',
          reply_markup: createStartKeyboard(webAppUrl, config)
        }
      );
    } else if (fs.existsSync(LOCAL_START_IMAGE)) {
      await ctx.replyWithPhoto(
        { source: LOCAL_START_IMAGE },
        {
          caption: welcomeText,
          parse_mode: 'HTML',
          reply_markup: createStartKeyboard(webAppUrl, config)
        }
      );
    } else {
      // Send text message with buttons (no image configured)
      await ctx.reply(
        welcomeText,
        {
          parse_mode: 'HTML',
          reply_markup: createStartKeyboard(webAppUrl, config)
        }
      );
    }
  } catch (error) {
    console.error('Error sending start message:', error);
    // Fallback to simple text message if image fails
    const config = await getStartConfig();
    await ctx.reply(
      formatWelcomeText(config.welcomeText, ctx),
      {
        reply_markup: createStartKeyboard(webAppUrl, config)
      }
    );
  }
}

/**
 * Validates the start flow configuration
 * @returns {Object} Validation result with valid flag and errors array
 */
export function validateStartFlowConfig() {
  const errors = [];
  const { imageUrl, welcomeText, channelUrl } = env.startFlow;
  
  if (!welcomeText || welcomeText.trim() === '') {
    errors.push('START_WELCOME_TEXT is required');
  }
  
  if (imageUrl && !isValidUrl(imageUrl)) {
    errors.push('START_IMAGE_URL must be a valid URL');
  }
  
  if (channelUrl && !isValidUrl(channelUrl)) {
    errors.push('START_CHANNEL_URL must be a valid URL');
  }
  
  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Validates if a string is a valid URL
 * @param {string} url - URL to validate
 * @returns {boolean}
 */
function isValidUrl(url) {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}
