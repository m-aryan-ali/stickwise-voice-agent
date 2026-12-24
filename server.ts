import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { FunctionDeclaration, GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function createAiClients(apiKey: string) {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const ttsAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  return { ai, ttsAi };
}

function resolveApiKey(req: express.Request): string | null {
  const headerKey = req.header('x-gemini-api-key')?.trim();
  if (headerKey) return headerKey;
  const envKey = process.env.GEMINI_API_KEY?.trim();
  if (envKey && envKey !== 'MY_GEMINI_API_KEY') return envKey;
  return null;
}

const FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'add_shop',
    description:
      'Register or add a new retail shop/customer to the distribution route list. Extract the shop name and optional area, phone, opening khata balance, and aliases.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: {
          type: Type.STRING,
          description: 'New shop name (e.g., Malik Store, Imran Bakery).',
        },
        area: {
          type: Type.STRING,
          description: 'Optional area, bazaar, or road (e.g., Gulberg, Station Road).',
        },
        phone: {
          type: Type.STRING,
          description: 'Optional contact phone number.',
        },
        openingBalancePkr: {
          type: Type.NUMBER,
          description: 'Optional opening credit/khata balance in PKR (0 or positive).',
        },
        aliases: {
          type: Type.ARRAY,
          description: 'Optional short names or alternate spellings for voice matching.',
          items: { type: Type.STRING },
        },
        notes: {
          type: Type.STRING,
          description: 'Optional registration note.',
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'add_product',
    description:
      'Add a brand-new product SKU to the van distribution catalog. Extract product name, unit sale rate in PKR, and optional cost price, opening stock quantity, category, SKU, low stock threshold, and aliases.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: {
          type: Type.STRING,
          description: 'New product name (e.g., Milk, Rusk, Biscuits, Eggs).',
        },
        ratePkr: {
          type: Type.NUMBER,
          description: 'Unit selling rate in PKR (positive number).',
        },
        costPkr: {
          type: Type.NUMBER,
          description: 'Optional unit cost price in PKR.',
        },
        quantity: {
          type: Type.INTEGER,
          description: 'Optional opening van stock quantity loaded (0 or positive integer).',
        },
        category: {
          type: Type.STRING,
          description: 'Optional product category (e.g., Dairy, Bakery Staples, Snacks).',
        },
        sku: {
          type: Type.STRING,
          description: 'Optional SKU code (e.g., MLK-003).',
        },
        lowStockThreshold: {
          type: Type.INTEGER,
          description: 'Optional low stock alert threshold.',
        },
        aliases: {
          type: Type.ARRAY,
          description: 'Optional alternate names or Roman Urdu aliases.',
          items: { type: Type.STRING },
        },
        notes: {
          type: Type.STRING,
          description: 'Optional note.',
        },
      },
      required: ['name', 'ratePkr'],
    },
  },
  {
    name: 'restock_inventory',
    description:
      'Load or add more stock units of one or more existing products into the delivery van inventory.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          description: 'List of existing products and positive integer quantities to add to van stock.',
          items: {
            type: Type.OBJECT,
            properties: {
              productQuery: {
                type: Type.STRING,
                description: 'Product name or alias (e.g., Bread, Cake).',
              },
              quantity: {
                type: Type.INTEGER,
                description: 'Positive integer units to load into van.',
              },
            },
            required: ['productQuery', 'quantity'],
          },
        },
        notes: {
          type: Type.STRING,
          description: 'Optional restock note.',
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'record_sale',
    description:
      'Record a van delivery sale of one or more products to a retail shop. Extract the shop name and line items with exact quantities. Do NOT compute prices or totals.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        shopQuery: {
          type: Type.STRING,
          description: 'Shop name or alias mentioned by the user (e.g., Saleem Dukanwala, Ali Store).',
        },
        items: {
          type: Type.ARRAY,
          description: 'List of products and integer quantities sold.',
          items: {
            type: Type.OBJECT,
            properties: {
              productQuery: {
                type: Type.STRING,
                description: 'Product name or alias (e.g., Bread, Double Roti, Cake).',
              },
              quantity: {
                type: Type.INTEGER,
                description: 'Number of units sold (positive integer).',
              },
            },
            required: ['productQuery', 'quantity'],
          },
        },
        paymentReceivedPkr: {
          type: Type.NUMBER,
          description: 'Optional upfront cash paid at delivery in PKR.',
        },
        notes: {
          type: Type.STRING,
          description: 'Optional delivery notes.',
        },
      },
      required: ['shopQuery', 'items'],
    },
  },
  {
    name: 'record_payment',
    description: 'Record a cash/khata payment received from a retail shop.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        shopQuery: {
          type: Type.STRING,
          description: 'Shop name or alias.',
        },
        amountPkr: {
          type: Type.NUMBER,
          description: 'Amount received in PKR.',
        },
        notes: {
          type: Type.STRING,
          description: 'Optional payment note.',
        },
      },
      required: ['shopQuery', 'amountPkr'],
    },
  },
  {
    name: 'record_return',
    description: 'Record product stock returned from a shop back to the delivery van.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        shopQuery: {
          type: Type.STRING,
          description: 'Shop name or alias returning items.',
        },
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              productQuery: {
                type: Type.STRING,
                description: 'Product name or alias.',
              },
              quantity: {
                type: Type.INTEGER,
                description: 'Positive integer quantity returned.',
              },
            },
            required: ['productQuery', 'quantity'],
          },
        },
        notes: {
          type: Type.STRING,
          description: 'Optional return reason.',
        },
      },
      required: ['shopQuery', 'items'],
    },
  },
  {
    name: 'check_stock',
    description: 'Check remaining van inventory stock for all products or a specific SKU.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productQuery: {
          type: Type.STRING,
          description: 'Optional specific product name to check.',
        },
      },
    },
  },
  {
    name: 'check_shop_balance',
    description: 'Check pending khata credit balance for one shop or all shops.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        shopQuery: {
          type: Type.STRING,
          description: 'Optional specific shop name.',
        },
      },
    },
  },
  {
    name: 'daily_summary',
    description: "Get today's distribution summary: total sales, cash recovery, pending credit, and remaining stock.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        scope: {
          type: Type.STRING,
          description: 'Summary scope, defaults to today.',
        },
      },
    },
  },
  {
    name: 'reverse_transaction',
    description: 'Void or reverse a previously committed ledger transaction.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        transactionId: {
          type: Type.STRING,
          description: 'Optional transaction ID like TX-0001 or invoice ID like INV-1001.',
        },
        query: {
          type: Type.STRING,
          description: 'User description of the transaction to reverse.',
        },
      },
    },
  },
];

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/gemini/status', (req, res) => {
    const envKey = process.env.GEMINI_API_KEY?.trim();
    const hasServerKey = Boolean(envKey && envKey !== 'MY_GEMINI_API_KEY');
    const hasRuntimeKey = Boolean(req.header('x-gemini-api-key')?.trim());
    const active = hasServerKey || hasRuntimeKey;

    res.json({
      hasServerKey,
      hasRuntimeKey,
      mode: active ? 'live' : 'demo',
      models: {
        transcribe: {
          id: 'gemini-3.5-transcribe',
          ready: active,
          label: 'Bilingual Urdu/English STT (mode="smart")',
        },
        nlu: {
          id: 'gemini-3.8-flash',
          ready: active,
          label: 'Structured Function Calling Entity Parser',
        },
        tts: {
          id: 'gemini-3.8-flash-tts',
          ready: active,
          label: 'Bilingual Roman Urdu Spoken Confirmations',
        },
      },
    });
  });

  app.post('/api/gemini/transcribe', async (req, res) => {
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      res.status(400).json({ code: 'NO_KEY', error: 'No Gemini API key configured.' });
      return;
    }

    const { audioBase64, mimeType, vocabularyHints } = req.body as {
      audioBase64?: string;
      mimeType?: string;
      vocabularyHints?: string[];
    };

    if (!audioBase64 || !mimeType) {
      res.status(400).json({ error: 'Missing audioBase64 or mimeType.' });
      return;
    }

    try {
      const { ai } = createAiClients(apiKey);
      const cleanMimeType = mimeType.split(';')[0].trim() || 'audio/webm';
      const hints = (vocabularyHints ?? []).join(', ');
      const prompt = [
        'Transcribe this Pakistani van-distribution voice command accurately.',
        'mode="smart". Preserve Roman Urdu, Urdu, or English words cleanly with numeric digits for quantities and PKR amounts.',
        hints ? `Domain vocabulary hints (shops & SKUs): ${hints}` : '',
        'Return ONLY the transcribed command text with no commentary. If silence or unintelligible, return an empty string.',
      ]
        .filter(Boolean)
        .join(' ');

      const runTranscribe = async (model: string) =>
        ai.models.generateContent({
          model,
          contents: {
            parts: [
              { inlineData: { mimeType: cleanMimeType, data: audioBase64 } },
              { text: prompt },
            ],
          },
        });

      let modelUsed = 'gemini-3.5-transcribe';
      let response;
      try {
        response = await runTranscribe(modelUsed);
      } catch (firstErr: unknown) {
        const msg = firstErr instanceof Error ? firstErr.message : '';
        if (msg.includes('404') || msg.includes('400') || msg.toLowerCase().includes('not found')) {
          modelUsed = 'gemini-4-hydrogen';
          response = await runTranscribe(modelUsed);
        } else {
          throw firstErr;
        }
      }

      res.json({
        transcript: (response.text ?? '').trim(),
        modelUsed,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Transcription failed';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/gemini/parse', async (req, res) => {
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      res.status(400).json({ code: 'NO_KEY', error: 'No Gemini API key configured.' });
      return;
    }

    const { utterance, shops, products } = req.body as {
      utterance?: string;
      shops?: Array<{ name: string; area: string; aliases: string[] }>;
      products?: Array<{ name: string; sku: string; aliases: string[] }>;
    };

    if (!utterance?.trim()) {
      res.status(400).json({ error: 'Missing utterance.' });
      return;
    }

    const { ai } = createAiClients(apiKey);
    const shopList = (shops ?? [])
      .map((s) => `${s.name} (Area: ${s.area}, Aliases: ${s.aliases.join(', ')})`)
      .join('; ');
    const skuList = (products ?? [])
      .map((p) => `${p.name} [${p.sku}] (Aliases: ${p.aliases.join(', ')})`)
      .join('; ');

    const systemInstruction = [
      'You are StockWise NLU Entity Parser for Pakistani retail van distribution.',
      'Your ONLY job is to map the user utterance (Roman Urdu, Urdu script, or English) to one of the declared function tools.',
      'NEVER calculate prices, totals, stock balances, or credit balances yourself.',
      `Registered Shops: ${shopList}`,
      `Van SKU Catalog: ${skuList}`,
      'Roman Urdu cues: "add shop / new shop / nayi dukan / dukan add karo" = add_shop; "add product / new product / naya product / item add karo" = add_product; "restock / load / van mein stock daal / add 20 bread to van" = restock_inventory; "utarey / liye / de do" = record_sale; "payment di / rupay diye / cash diya / wasool" = record_payment; "wapis kiye / return" = record_return; "kitna stock baqi hai" = check_stock; "khata / udhar / balance" = check_shop_balance; "aaj ki total sales / hisab" = daily_summary; "reverse / void / undo" = reverse_transaction.',
    ].join('\n');

    const callModel = async (model: string) =>
      ai.models.generateContent({
        model,
        contents: utterance,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: FUNCTION_DECLARATIONS }],
        },
      });

    try {
      let modelUsed = 'gemini-3.8-flash';
      let response;
      try {
        response = await callModel(modelUsed);
      } catch (firstErr: unknown) {
        const msg = firstErr instanceof Error ? firstErr.message : '';
        if (msg.includes('404') || msg.toLowerCase().includes('not found')) {
          modelUsed = 'gemini-4-hydrogen';
          response = await callModel(modelUsed);
        } else {
          throw firstErr;
        }
      }

      const fnCall = response.functionCalls?.[0];
      if (fnCall && fnCall.name) {
        res.json({
          parsed: {
            intent: fnCall.name,
            ...(fnCall.args ?? {}),
          },
          modelUsed,
        });
        return;
      }

      res.json({
        parsed: {
          intent: 'unknown',
          reason: (response.text ?? '').trim() || 'Could not map command to a distribution action.',
        },
        modelUsed,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'NLU parsing failed';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/gemini/tts', async (req, res) => {
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      res.status(400).json({ code: 'NO_KEY', error: 'No Gemini API key configured.' });
      return;
    }

    const { text } = req.body as { text?: string };
    if (!text?.trim()) {
      res.status(400).json({ error: 'Missing text for TTS.' });
      return;
    }

    const { ttsAi } = createAiClients(apiKey);
    const runTts = async (model: string) =>
      ttsAi.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: 'Clear, polite Pakistani retail distribution assistant speaking natural Urdu and English.',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

    try {
      let modelUsed = 'gemini-3.8-flash-tts';
      let response;
      try {
        response = await runTts(modelUsed);
      } catch (firstErr: unknown) {
        const msg = firstErr instanceof Error ? firstErr.message : '';
        if (msg.includes('404') || msg.toLowerCase().includes('not found')) {
          modelUsed = 'gemini-3.8-flash-lite-tts';
          response = await runTts(modelUsed);
        } else {
          throw firstErr;
        }
      }

      const audioBase64 =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (!audioBase64) {
        res.status(502).json({ error: 'TTS response returned empty audio.' });
        return;
      }

      res.json({
        audioBase64,
        mimeType: 'audio/wav',
        modelUsed,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'TTS generation failed';
      res.status(502).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StockWise server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
