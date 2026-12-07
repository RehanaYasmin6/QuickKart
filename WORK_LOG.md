# QuickKart – Work Log

## Project: Quick Commerce Application

### Work Completed

**1. Frontend Development**
- Created the React application using Vite.
- Developed Login, Dashboard and Add/Edit pages.
- Implemented Customer, Store, Rider and Admin role-based views.
- Added order creation, viewing, updating and deletion.
- Implemented search, filtering and pagination.
- Added ID proof file type and size validation.

**2. Backend Development**
- Created the AWS Lambda backend using Node.js.
- Connected the backend through Amazon API Gateway.
- Implemented login and order-related API operations.
- Connected the application to DynamoDB.

**3. Database Setup**
- Created `QuickKartUsers`.
- Created `QuickKartProducts`.
- Created `QuickKartOrders`.
- Added the required user accounts and product records.

**4. AWS Storage**
- Created a private S3 bucket for ID proof uploads.
- Configured a separate S3 bucket for frontend hosting.
- Enabled static website hosting and uploaded the production build.

**5. Deployment**
- Built the React application using `npm run build`.
- Successfully deployed the frontend to Amazon S3.
- Connected the frontend with the API Gateway backend.
- Verified that the hosted login page opens.

**6. Version Control**
- Initialized Git in the project directory.
- Created `.gitignore`, `README.md` and `MISTAKES.md`.
- Created a GitHub repository.
- Uploaded the project to the `main` branch.

### Project Status

Frontend development, AWS backend setup, database configuration, hosting and GitHub upload have been completed.

**Live Website:**  
http://quickkart-frontend-738470137414.s3-website.eu-north-1.amazonaws.com

**GitHub Repository:**  
https://github.com/RehanaYasmin6/QuickKart
