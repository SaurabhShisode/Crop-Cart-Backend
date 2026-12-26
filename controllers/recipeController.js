import { Groq } from 'groq-sdk';
import Crop from '../models/Crops.js';
import { HttpError } from '../lib/httpError.js';

let groq;
const remembered = new Map();
const MAX_REMEMBERED = 300;

export function readIngredients(text) {
  const names = text
    .replace(/[^a-zA-Z0-9,\n ]/g, '')
    .split(/[,\n]/)
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 1 && item.length <= 40);
  return [...new Set(names)].slice(0, 30);
}

async function askForIngredients(meal) {
  groq ??= new Groq({ apiKey: process.env.GROQ_API_KEY });
  const chat = await groq.chat.completions.create({
    messages: [
      {
        role: 'system',
        content: 'Return only a comma-separated list of raw ingredients with no explanation, no instructions.',
      },
      {
        role: 'user',
        content: `Give only ingredients for "${meal}". Like: paneer, tomato, onion, garlic. No extra words.`,
      },
    ],
    model: 'llama-3.1-8b-instant',
    temperature: 0.5,
    max_tokens: 500,
    top_p: 1,
  });
  return readIngredients(chat.choices[0]?.message?.content || '');
}

export const getMatchedIngredientsFromDB = async (req, res) => {
  const meal = typeof req.body?.mealName === 'string' ? req.body.mealName.trim().replace(/["\n]/g, ' ') : '';
  if (meal.length < 3 || meal.length > 60) throw new HttpError(400, 'Type a dish between 3 and 60 letters long');

  const key = meal.toLowerCase();
  let ingredients = remembered.get(key);
  if (!ingredients) {
    try {
      ingredients = await askForIngredients(meal);
    } catch (error) {
      console.error('Could not get ingredients:', error.message);
      throw new HttpError(503, 'The recipe helper is not answering right now. Please try again in a while.');
    }
    if (ingredients.length) {
      if (remembered.size >= MAX_REMEMBERED) remembered.delete(remembered.keys().next().value);
      remembered.set(key, ingredients);
    }
  }

  const crops = ingredients.length
    ? await Crop.find({ $or: ingredients.map((name) => ({ name: { $regex: name, $options: 'i' } })) })
    : [];
  res.json({ matchedIngredients: crops, allIngredientsFromAI: ingredients });
};
