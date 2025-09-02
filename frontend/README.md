# PII Cleaner Frontend

React TypeScript frontend built with Vite for the PII Cleaner application.

## Features

- **File Upload**: Drag & drop or click to upload CSV/TXT files
- **PII Type Selection**: Choose which PII types to detect (Aadhaar, PAN, Email, Phone, Credit Card)
- **De-identification Methods**: Select per-type de-identification methods (Mask, Pseudonymize, Domain-only)
- **Real-time Results**: View detected PII matches in an interactive table
- **Inline Editing**: Edit de-identified values before downloading
- **File Downloads**: Download cleaned files and scan reports
- **Responsive Design**: Works on desktop and mobile devices

## Quick Start

### 1. Install Dependencies

```bash
cd frontend
npm install
```

### 2. Start Development Server

```bash
npm run dev
```

The frontend will be available at `http://localhost:5173`

### 3. Build for Production

```bash
npm run build
```

### 4. Preview Production Build

```bash
npm run preview
```

## Scripts

- `npm run dev` - Start development server with hot reload
- `npm run build` - Build for production
- `npm run preview` - Preview production build locally
- `npm run lint` - Run ESLint

## Project Structure

```
frontend/
├── src/
│   ├── api/
│   │   └── client.ts           # API client with TypeScript types
│   ├── components/
│   │   └── MatchTable.tsx      # PII matches table with editing
│   ├── pages/
│   │   ├── UploadPage.tsx      # File upload and configuration
│   │   └── ResultsPage.tsx     # Results display and downloads
│   ├── styles/
│   │   └── tailwind.css        # Tailwind CSS configuration
│   ├── App.tsx                 # Main app with routing
│   └── main.tsx                # Application entry point
├── package.json                # Dependencies and scripts
├── vite.config.ts             # Vite configuration
├── tailwind.config.js         # Tailwind CSS configuration
└── README.md                  # This file
```

## API Integration

The frontend communicates with the FastAPI backend running on `http://localhost:8000`.

### Key API Endpoints

- `POST /api/scan` - Upload and scan file
- `GET /api/result/{jobId}` - Get scan results
- `POST /api/save-edits/{jobId}` - Save edited values
- `GET /api/download/{jobId}` - Download cleaned file
- `GET /api/download-report/{jobId}` - Download scan report

### Example Usage Flow

1. **Upload**: User selects file and PII types/methods
2. **Submit**: File uploaded to backend with configuration
3. **Processing**: Frontend polls for job completion
4. **Results**: Display matches in editable table
5. **Edit**: User can modify de-identified values
6. **Download**: Get cleaned file and scan report

## Testing

### Manual Testing Checklist

1. **File Upload**:
   - ✅ Drag & drop works
   - ✅ Click to browse works
   - ✅ File validation (CSV/TXT only)
   - ✅ File size validation
   - ✅ Error handling

2. **Configuration**:
   - ✅ PII type selection
   - ✅ De-identification method selection
   - ✅ Form validation

3. **Results**:
   - ✅ Job status polling
   - ✅ Results display
   - ✅ Inline editing
   - ✅ Download functionality

4. **Error Handling**:
   - ✅ Network errors
   - ✅ Server errors
   - ✅ Invalid responses

### React Testing Library (Future)

```bash
npm install --save-dev @testing-library/react @testing-library/jest-dom
```

Example test structure:
```typescript
// src/__tests__/UploadPage.test.tsx
import { render, screen, fireEvent } from '@testing-library/react';
import UploadPage from '../pages/UploadPage';

test('renders upload form', () => {
  render(<UploadPage />);
  expect(screen.getByText('PII Cleaner')).toBeInTheDocument();
});
```

## Configuration

### Environment Variables

Create `.env.local` for local development:

```
VITE_API_BASE_URL=http://localhost:8000
```

### Tailwind CSS

The app uses Tailwind CSS for styling. Configuration is in:
- `tailwind.config.js` - Tailwind configuration
- `postcss.config.js` - PostCSS configuration
- `src/styles/tailwind.css` - Custom styles and Tailwind imports

## Troubleshooting

### Common Issues

1. **API Connection Error**:
   - Ensure backend is running on `http://localhost:8000`
   - Check CORS configuration in backend
   - Verify API endpoints in `src/api/client.ts`

2. **File Upload Fails**:
   - Check file size (max 10MB)
   - Verify file format (CSV/TXT only)
   - Check backend logs for errors

3. **Build Errors**:
   - Run `npm install` to ensure dependencies
   - Check TypeScript errors with `npm run lint`
   - Clear node_modules and reinstall if needed

4. **Styling Issues**:
   - Ensure Tailwind CSS is properly configured
   - Check browser developer tools for CSS issues
   - Verify PostCSS is processing Tailwind directives

### Development Tips

1. **Hot Reload**: Vite provides fast hot reload during development
2. **TypeScript**: All components are typed - check errors in VS Code
3. **API Client**: Use the typed API client in `src/api/client.ts`
4. **State Management**: Uses React hooks (useState, useEffect)
5. **Routing**: React Router for client-side routing

## Deployment

### Static Hosting

Build and deploy to any static hosting service:

```bash
npm run build
# Deploy dist/ folder to your hosting service
```

### Docker

```dockerfile
FROM node:18-alpine as build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

### Environment-specific Builds

For different environments, create environment-specific config:

- `.env.development` - Development environment
- `.env.production` - Production environment
- `.env.local` - Local overrides (not committed)

The frontend will automatically use the appropriate environment variables based on the build mode.
