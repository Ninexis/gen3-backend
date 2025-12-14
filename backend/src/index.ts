import { APIGatewayProxyEventV2, APIGatewayProxyResultV2, Handler } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand, DeleteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

// Environment variables
const TABLE_NAME = process.env.TABLE_NAME || '';
const CORS_ALLOWED_ORIGINS = process.env.CORS_ALLOWED_ORIGINS || '*';

// DynamoDB client
const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

// CORS headers
const getCorsHeaders = (origin?: string): Record<string, string> => {
  const allowedOrigins = CORS_ALLOWED_ORIGINS.split(',');
  const allowOrigin = allowedOrigins.includes('*') || (origin && allowedOrigins.includes(origin))
    ? (origin || '*')
    : allowedOrigins[0];

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '300',
  };
};

// Response helper
const response = (statusCode: number, body: any, origin?: string): APIGatewayProxyResultV2 => ({
  statusCode,
  headers: {
    'Content-Type': 'application/json',
    ...getCorsHeaders(origin),
  },
  body: JSON.stringify(body),
});

// Generate ID
const generateId = (): string => {
  return `item-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
};

// Clicker key
const CLICK_ID = 'cloud-counter';

// Get click count
const handleGetClick = async (origin?: string): Promise<APIGatewayProxyResultV2> => {
  try {
    const result = await docClient.send(new GetCommand({
      TableName: TABLE_NAME,
      Key: { id: CLICK_ID },
    }));

    const count = result.Item?.count ?? 0;

    return response(200, { id: CLICK_ID, count }, origin);
  } catch (error) {
    console.error('Error getting click count:', error);
    return response(500, { error: 'Failed to get click count' }, origin);
  }
};

// Increment click count atomically
const handleIncrementClick = async (origin?: string): Promise<APIGatewayProxyResultV2> => {
  try {
    const now = new Date().toISOString();

    const result = await docClient.send(new UpdateCommand({
      TableName: TABLE_NAME,
      Key: { id: CLICK_ID },
      UpdateExpression: 'SET #c = if_not_exists(#c, :start) + :inc, #u = :now',
      ExpressionAttributeNames: { '#c': 'count', '#u': 'updatedAt' },
      ExpressionAttributeValues: { ':inc': 1, ':start': 0, ':now': now },
      ReturnValues: 'ALL_NEW',
    }));

    return response(200, result.Attributes || { id: CLICK_ID, count: 0 }, origin);
  } catch (error) {
    console.error('Error incrementing click count:', error);
    return response(500, { error: 'Failed to increment click count' }, origin);
  }
};

// Reset click count (dev only)
const handleResetClick = async (origin?: string): Promise<APIGatewayProxyResultV2> => {
  try {
    const now = new Date().toISOString();

    const result = await docClient.send(new UpdateCommand({
      TableName: TABLE_NAME,
      Key: { id: CLICK_ID },
      UpdateExpression: 'SET #c = :zero, #u = :now',
      ExpressionAttributeNames: { '#c': 'count', '#u': 'updatedAt' },
      ExpressionAttributeValues: { ':zero': 0, ':now': now },
      ReturnValues: 'ALL_NEW',
    }));

    return response(200, result.Attributes || { id: CLICK_ID, count: 0 }, origin);
  } catch (error) {
    console.error('Error resetting click count:', error);
    return response(500, { error: 'Failed to reset click count' }, origin);
  }
};

// Health check handler
const handleHealth = async (origin?: string): Promise<APIGatewayProxyResultV2> => {
  return response(200, {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    environment: process.env.ENVIRONMENT || 'unknown',
  }, origin);
};

// Get all items
const handleGetItems = async (origin?: string): Promise<APIGatewayProxyResultV2> => {
  try {
    const result = await docClient.send(new ScanCommand({
      TableName: TABLE_NAME,
    }));

    return response(200, {
      items: result.Items || [],
      count: result.Count || 0,
    }, origin);
  } catch (error) {
    console.error('Error getting items:', error);
    return response(500, { error: 'Failed to get items' }, origin);
  }
};

// Get single item
const handleGetItem = async (id: string, origin?: string): Promise<APIGatewayProxyResultV2> => {
  try {
    const result = await docClient.send(new GetCommand({
      TableName: TABLE_NAME,
      Key: { id },
    }));

    if (!result.Item) {
      return response(404, { error: 'Item not found' }, origin);
    }

    return response(200, result.Item, origin);
  } catch (error) {
    console.error('Error getting item:', error);
    return response(500, { error: 'Failed to get item' }, origin);
  }
};

// Create item
const handleCreateItem = async (body: string, origin?: string): Promise<APIGatewayProxyResultV2> => {
  try {
    const data = JSON.parse(body);
    
    if (!data.name) {
      return response(400, { error: 'Name is required' }, origin);
    }

    const item = {
      id: generateId(),
      name: data.name,
      description: data.description || '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await docClient.send(new PutCommand({
      TableName: TABLE_NAME,
      Item: item,
    }));

    return response(201, item, origin);
  } catch (error) {
    console.error('Error creating item:', error);
    return response(500, { error: 'Failed to create item' }, origin);
  }
};

// Update item
const handleUpdateItem = async (id: string, body: string, origin?: string): Promise<APIGatewayProxyResultV2> => {
  try {
    // First, get the existing item
    const getResult = await docClient.send(new GetCommand({
      TableName: TABLE_NAME,
      Key: { id },
    }));

    if (!getResult.Item) {
      return response(404, { error: 'Item not found' }, origin);
    }

    const data = JSON.parse(body);
    const updatedItem = {
      ...getResult.Item,
      name: data.name || getResult.Item.name,
      description: data.description !== undefined ? data.description : getResult.Item.description,
      updatedAt: new Date().toISOString(),
    };

    await docClient.send(new PutCommand({
      TableName: TABLE_NAME,
      Item: updatedItem,
    }));

    return response(200, updatedItem, origin);
  } catch (error) {
    console.error('Error updating item:', error);
    return response(500, { error: 'Failed to update item' }, origin);
  }
};

// Delete item
const handleDeleteItem = async (id: string, origin?: string): Promise<APIGatewayProxyResultV2> => {
  try {
    await docClient.send(new DeleteCommand({
      TableName: TABLE_NAME,
      Key: { id },
    }));

    return response(204, {}, origin);
  } catch (error) {
    console.error('Error deleting item:', error);
    return response(500, { error: 'Failed to delete item' }, origin);
  }
};

// Main handler
export const handler: Handler<APIGatewayProxyEventV2, APIGatewayProxyResultV2> = async (event) => {
  console.log('Event:', JSON.stringify(event, null, 2));

  const { requestContext, rawPath, body } = event;
  const method = requestContext.http.method;
  const origin = event.headers?.origin;

  // Handle CORS preflight
  if (method === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: getCorsHeaders(origin),
      body: '',
    };
  }

  // Remove /api prefix if present (CloudFront forwards with it)
  const path = rawPath.replace(/^\/api/, '');

  // Route handling
  try {
    // Health check
    if (path === '/health' && method === 'GET') {
      return handleHealth(origin);
    }

    // Clicker endpoints
    if (path === '/click' && method === 'GET') {
      return handleGetClick(origin);
    }

    if (path === '/click/increment' && method === 'POST') {
      return handleIncrementClick(origin);
    }

    if (path === '/click/reset' && method === 'POST') {
      return handleResetClick(origin);
    }

    // Items endpoints
    if (path === '/items') {
      if (method === 'GET') {
        return handleGetItems(origin);
      }
      if (method === 'POST') {
        return handleCreateItem(body || '{}', origin);
      }
    }

    // Single item endpoints
    const itemMatch = path.match(/^\/items\/([^/]+)$/);
    if (itemMatch) {
      const id = itemMatch[1];
      
      if (method === 'GET') {
        return handleGetItem(id, origin);
      }
      if (method === 'PUT') {
        return handleUpdateItem(id, body || '{}', origin);
      }
      if (method === 'DELETE') {
        return handleDeleteItem(id, origin);
      }
    }

    // Not found
    return response(404, { error: 'Not found', path, method }, origin);
  } catch (error) {
    console.error('Unhandled error:', error);
    return response(500, { error: 'Internal server error' }, origin);
  }
};
