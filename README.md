# QuickKart – Quick Commerce Application

## Project Overview
QuickKart is a web-based quick commerce application where customers place grocery orders, store staff accept orders and assign riders, and riders deliver orders.

## Technologies Used
- React.js
- CSS
- AWS Lambda (Node.js 22)
- Amazon API Gateway
- Amazon DynamoDB
- Amazon S3

## Main Features
- Login with Customer, Store, Rider and Admin roles.
- Create, view, update and delete orders.
- Search and filter orders with pagination.
- Check product stock before placing orders.
- Assign one rider to each order.
- Follow the required order status sequence.
- Upload ID proof files with file type and size validation.
- Restrict access to admin pages.

## AWS Database Tables
- QuickKartUsers
- QuickKartProducts
- QuickKartOrders

## Run Locally

1. Clone the repository.
2. Open the project folder.
3. Install dependencies:

   npm install

4. Start the application:

   npm run dev

## Production Build

Run:

   npm run build

The production files are generated in the dist folder.

## Live Website

http://quickkart-frontend-738470137414.s3-website.eu-north-1.amazonaws.com

## Backend API

https://m8gqabmx06.execute-api.eu-north-1.amazonaws.com

## Deployment
The React frontend is hosted using Amazon S3. Backend operations are handled by AWS Lambda through Amazon API Gateway, with data stored in Amazon DynamoDB. ID proof files are stored in a separate private S3 bucket.
