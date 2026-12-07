
import { randomUUID } from "node:crypto";
import {
  DynamoDBClient
} from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  ScanCommand,
  PutCommand,
  UpdateCommand,
  DeleteCommand,
  TransactWriteCommand
} from "@aws-sdk/lib-dynamodb";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const client = new DynamoDBClient({ region: "eu-north-1" });
const db = DynamoDBDocumentClient.from(client);
const s3 = new S3Client({ region: "eu-north-1" });

const ORDERS = "QuickKartOrders";
const USERS = "QuickKartUsers";
const PRODUCTS = "QuickKartProducts";
const BUCKET = "quickkart-id-proofs";

const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type,authorization",
  "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS"
};

function response(statusCode, data) {
  return {
    statusCode,
    headers,
    body: JSON.stringify(data)
  };
}

function getBody(event) {
  try {
    return JSON.parse(event.body || "{}");
  } catch {
    return {};
  }
}

async function getUser(userId) {
  if (!userId) return null;

  const result = await db.send(new GetCommand({
    TableName: USERS,
    Key: { userId }
  }));

  return result.Item || null;
}

export const handler = async (event) => {
  try {
    const method = event.requestContext?.http?.method || event.httpMethod;
    const path = event.rawPath || event.path || "/";
    const body = getBody(event);
    const params = event.queryStringParameters || {};

    if (method === "OPTIONS") {
      return {
        statusCode: 200,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "content-type,authorization",
          "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS"
        },
        body: ""
      };
    }

    // LOGIN
    if (method === "POST" && path === "/login") {
      const result = await db.send(new ScanCommand({
        TableName: USERS,
        FilterExpression: "email = :email",
        ExpressionAttributeValues: {
          ":email": String(body.email || "").trim().toLowerCase()
        }
      }));

      const user = result.Items?.[0];

      if (!user || user.password !== body.password) {
        return response(401, { message: "Invalid email or password" });
      }

      return response(200, {
        message: "Login successful",
        user: {
          userId: user.userId,
          email: user.email,
          role: user.role
        }
      });
    }

    // GET PRODUCTS
    if (method === "GET" && path === "/products") {
      const result = await db.send(new ScanCommand({
        TableName: PRODUCTS
      }));

      return response(200, {
        products: result.Items || []
      });
    }

    // CREATE ORDER
    if (method === "POST" && path === "/orders") {
      const user = await getUser(body.customerId);

      if (!user || user.role !== "Customer") {
        return response(403, { message: "Access denied" });
      }

      const quantity = Number(body.quantity);

      if (!body.productId || !Number.isInteger(quantity) || quantity < 1) {
        return response(400, { message: "Enter valid order details" });
      }

      const productResult = await db.send(new GetCommand({
        TableName: PRODUCTS,
        Key: { productId: body.productId }
      }));

      const product = productResult.Item;

      if (!product || Number(product.stock) < quantity) {
        return response(400, { message: "Out of Stock" });
      }

      const orderId = randomUUID();

      const order = {
        orderId,
        customerId: user.userId,
        customerEmail: user.email,
        productId: body.productId,
        productName: product.name,
        quantity,
        status: "Placed",
        riderId: "",
        riderEmail: "",
        proofName: body.proofName || "",
        proofKey: body.proofKey || "",
        createdAt: new Date().toISOString()
      };

      await db.send(new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: PRODUCTS,
              Key: { productId: body.productId },
              UpdateExpression: "SET stock = stock - :qty",
              ConditionExpression: "stock >= :qty",
              ExpressionAttributeValues: {
                ":qty": quantity
              }
            }
          },
          {
            Put: {
              TableName: ORDERS,
              Item: order,
              ConditionExpression: "attribute_not_exists(orderId)"
            }
          }
        ]
      }));

      return response(201, {
        message: "Order placed",
        order
      });
    }

    // READ, SEARCH AND PAGINATE ORDERS
    if (method === "GET" && path === "/orders") {
      const user = await getUser(params.userId);

      if (!user) {
        return response(401, { message: "Please login again" });
      }

      let allOrders = [];
      let lastKey;

      do {
        const result = await db.send(new ScanCommand({
          TableName: ORDERS,
          ExclusiveStartKey: lastKey
        }));

        allOrders = allOrders.concat(result.Items || []);
        lastKey = result.LastEvaluatedKey;
      } while (lastKey);

      if (user.role === "Customer") {
        allOrders = allOrders.filter(
          order => order.customerId === user.userId
        );
      }

      if (user.role === "Rider") {
        allOrders = allOrders.filter(
          order => order.riderId === user.userId
        );
      }

      if (params.search) {
        const search = params.search.toLowerCase();

        allOrders = allOrders.filter(order =>
          `${order.orderId} ${order.customerEmail} ${order.productName} ${order.status}`
            .toLowerCase()
            .includes(search)
        );
      }

      if (params.status) {
        allOrders = allOrders.filter(
          order => order.status === params.status
        );
      }

      allOrders.sort((a, b) =>
        String(b.createdAt).localeCompare(String(a.createdAt))
      );

      const page = Math.max(1, Number(params.page) || 1);
      const pageSize = 10;
      const total = allOrders.length;
      const orders = allOrders.slice(
        (page - 1) * pageSize,
        page * pageSize
      );

      return response(200, {
        orders,
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize)
      });
    }

    // READ ONE ORDER
    if (method === "GET" && path.startsWith("/orders/")) {
      const orderId = path.split("/")[2];

      const result = await db.send(new GetCommand({
        TableName: ORDERS,
        Key: { orderId }
      }));

      if (!result.Item) {
        return response(404, { message: "Order not found" });
      }

      return response(200, { order: result.Item });
    }

    // EDIT ORDER QUANTITY
    if (method === "PUT" && path.startsWith("/orders/")) {
      const orderId = path.split("/")[2];
      const user = await getUser(body.userId);

      if (!user || user.role !== "Customer") {
        return response(403, { message: "Access denied" });
      }

      const result = await db.send(new GetCommand({
        TableName: ORDERS,
        Key: { orderId }
      }));

      const order = result.Item;

      if (!order || order.customerId !== user.userId) {
        return response(404, { message: "Order not found" });
      }

      if (order.status !== "Placed") {
        return response(400, {
          message: "Only placed orders can be edited"
        });
      }

      const quantity = Number(body.quantity);

      if (!Number.isInteger(quantity) || quantity < 1) {
        return response(400, { message: "Invalid quantity" });
      }

      if (body.productId && body.productId !== order.productId) {
        return response(400, {
          message: "Product cannot be changed while editing"
        });
      }

      const difference = quantity - order.quantity;

      const actions = [];

      if (difference > 0) {
        actions.push({
          Update: {
            TableName: PRODUCTS,
            Key: { productId: order.productId },
            UpdateExpression: "SET stock = stock - :qty",
            ConditionExpression: "stock >= :qty",
            ExpressionAttributeValues: { ":qty": difference }
          }
        });
      } else if (difference < 0) {
        actions.push({
          Update: {
            TableName: PRODUCTS,
            Key: { productId: order.productId },
            UpdateExpression: "SET stock = stock + :qty",
            ExpressionAttributeValues: { ":qty": Math.abs(difference) }
          }
        });
      }

      actions.push({
        Update: {
          TableName: ORDERS,
          Key: { orderId },
          UpdateExpression: "SET quantity = :qty, proofName = :proof",
          ConditionExpression: "#status = :placed AND customerId = :customer",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: {
            ":qty": quantity,
            ":proof": body.proofName || order.proofName || "",
            ":placed": "Placed",
            ":customer": user.userId
          }
        }
      });

      await db.send(new TransactWriteCommand({
        TransactItems: actions
      }));

      return response(200, { message: "Order updated" });
    }

    // ACCEPT ORDER AND ASSIGN ONE RIDER
    // UPDATE RIDER DELIVERY STATUS
    if (method === "PATCH" && path.startsWith("/orders/")) {
      const orderId = path.split("/")[2];
      const user = await getUser(body.userId);

      if (!user) {
        return response(401, { message: "Please login again" });
      }

      const result = await db.send(new GetCommand({
        TableName: ORDERS,
        Key: { orderId }
      }));

      const order = result.Item;

      if (!order) {
        return response(404, { message: "Order not found" });
      }

      const nextStatus = {
        Placed: "Accepted",
        Accepted: "Picked",
        Picked: "Out for Delivery",
        "Out for Delivery": "Delivered"
      };

      if (body.status !== nextStatus[order.status]) {
        return response(400, { message: "Invalid status change" });
      }

      if (body.status === "Accepted") {
        if (user.role !== "Store") {
          return response(403, { message: "Access denied" });
        }

        const rider = await getUser(body.riderId);

        if (!rider || rider.role !== "Rider") {
          return response(400, { message: "Enter a valid rider ID" });
        }

        await db.send(new UpdateCommand({
          TableName: ORDERS,
          Key: { orderId },
          UpdateExpression: "SET #status = :newStatus, riderId = :riderId, riderEmail = :riderEmail",
          ConditionExpression: "#status = :oldStatus AND attribute_not_exists(riderId)",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: {
            ":newStatus": "Accepted",
            ":oldStatus": "Placed",
            ":riderId": rider.userId,
            ":riderEmail": rider.email
          }
        }));
      } else {
        if (
          user.role !== "Rider" ||
          order.riderId !== user.userId
        ) {
          return response(403, { message: "Access denied" });
        }

        await db.send(new UpdateCommand({
          TableName: ORDERS,
          Key: { orderId },
          UpdateExpression: "SET #status = :newStatus",
          ConditionExpression: "#status = :oldStatus AND riderId = :riderId",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: {
            ":newStatus": body.status,
            ":oldStatus": order.status,
            ":riderId": user.userId
          }
        }));
      }

      return response(200, { message: "Order status updated" });
    }

    // CANCEL ORDER OR ADMIN DELETE
    if (method === "DELETE" && path.startsWith("/orders/")) {
      const orderId = path.split("/")[2];
      const user = await getUser(params.userId || body.userId);

      if (!user) {
        return response(401, { message: "Please login again" });
      }

      const result = await db.send(new GetCommand({
        TableName: ORDERS,
        Key: { orderId }
      }));

      const order = result.Item;

      if (!order) {
        return response(404, { message: "Order not found" });
      }

      if (
        user.role !== "Admin" &&
        (user.role !== "Customer" || order.customerId !== user.userId)
      ) {
        return response(403, { message: "Access denied" });
      }

      if (["Picked", "Out for Delivery", "Delivered"].includes(order.status)) {
        return response(400, { message: "Cannot cancel after Picked" });
      }

      await db.send(new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: PRODUCTS,
              Key: { productId: order.productId },
              UpdateExpression: "SET stock = stock + :qty",
              ExpressionAttributeValues: {
                ":qty": order.quantity
              }
            }
          },
          {
            Delete: {
              TableName: ORDERS,
              Key: { orderId },
              ConditionExpression: "#status = :oldStatus",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":oldStatus": order.status
              }
            }
          }
        ]
      }));

      return response(200, { message: "Order cancelled" });
    }

    // UPLOAD ID PROOF
    if (method === "POST" && path === "/id-proof") {
      const user = await getUser(body.userId);

      if (!user) {
        return response(401, { message: "Please login again" });
      }

      const allowedTypes = [
        "application/pdf",
        "image/jpeg",
        "image/jpg"
      ];

      if (!body.fileName || !allowedTypes.includes(body.contentType)) {
        return response(400, {
          message: "Only PDF and JPG files are allowed"
        });
      }

      const file = Buffer.from(body.fileBase64 || "", "base64");

      if (!file.length || file.length > 2 * 1024 * 1024) {
        return response(400, {
          message: "File must not exceed 2 MB"
        });
      }

      const key = `${user.userId}/${randomUUID()}-${body.fileName}`;

      await s3.send(new PutObjectCommand({
        Bucket: BUCKET,
        Key: key,
        Body: file,
        ContentType: body.contentType
      }));

      return response(200, {
        message: "ID proof uploaded",
        fileKey: key
      });
    }

    return response(404, { message: "Route not found" });

  } catch (error) {
    console.error("Backend error:", error);

    if (
      error.name === "TransactionCanceledException" ||
      error.name === "ConditionalCheckFailedException"
    ) {
      return response(400, {
        message: "Request could not be completed. Check stock or order status."
      });
    }

    return response(500, {
      message: "Internal server error"
    });
  }
};
