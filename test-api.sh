#!/bin/bash

# Test script to simulate telemetry data ingestion
# This script sends sample data to the API to demonstrate functionality

API_BASE_URL="http://localhost:3000"

echo "======================================"
echo "Energy Ingestion Engine - Test Script"
echo "======================================"
echo ""

# Colors for output
GREEN='\033[0;32m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Function to test endpoint
test_endpoint() {
    local method=$1
    local endpoint=$2
    local data=$3
    local description=$4
    
    echo -e "${BLUE}Testing: $description${NC}"
    echo "Endpoint: $method $endpoint"
    
    if [ "$method" = "POST" ]; then
        response=$(curl -s -w "\n%{http_code}" -X POST "$API_BASE_URL$endpoint" \
            -H "Content-Type: application/json" \
            -d "$data")
    else
        response=$(curl -s -w "\n%{http_code}" -X GET "$API_BASE_URL$endpoint")
    fi
    
    http_code=$(echo "$response" | tail -n1)
    body=$(echo "$response" | sed '$d')
    
    if [ "$http_code" -eq 200 ] || [ "$http_code" -eq 201 ]; then
        echo -e "${GREEN}✓ Success (HTTP $http_code)${NC}"
        echo "Response: $body"
    else
        echo -e "${RED}✗ Failed (HTTP $http_code)${NC}"
        echo "Response: $body"
    fi
    echo ""
}

# Wait for API to be ready
echo "Checking if API is ready..."
max_attempts=30
attempt=0
while [ $attempt -lt $max_attempts ]; do
    if curl -s "$API_BASE_URL" > /dev/null 2>&1; then
        echo -e "${GREEN}✓ API is ready${NC}"
        echo ""
        break
    fi
    attempt=$((attempt + 1))
    if [ $attempt -eq $max_attempts ]; then
        echo -e "${RED}✗ API is not responding. Please start the application first.${NC}"
        exit 1
    fi
    sleep 1
done

# Test 1: Ingest single meter reading
test_endpoint "POST" "/v1/ingest/meter" '{
  "meterId": "MTR001",
  "kwhConsumedAc": 0.15,
  "voltage": 240.5,
  "timestamp": "2025-02-09T10:30:00Z"
}' "Ingest Single Meter Reading"

# Test 2: Ingest single vehicle reading
test_endpoint "POST" "/v1/ingest/vehicle" '{
  "vehicleId": "VEH001",
  "soc": 87.5,
  "kwhDeliveredDc": 0.128,
  "batteryTemp": 33.2,
  "timestamp": "2025-02-09T10:30:00Z"
}' "Ingest Single Vehicle Reading"

# Test 3: Batch ingest meter readings
test_endpoint "POST" "/v1/ingest/meter/batch" '{
  "data": [
    {
      "meterId": "MTR001",
      "kwhConsumedAc": 0.12,
      "voltage": 239.8,
      "timestamp": "2025-02-09T10:31:00Z"
    },
    {
      "meterId": "MTR002",
      "kwhConsumedAc": 0.14,
      "voltage": 240.2,
      "timestamp": "2025-02-09T10:31:00Z"
    },
    {
      "meterId": "MTR003",
      "kwhConsumedAc": 0.13,
      "voltage": 239.5,
      "timestamp": "2025-02-09T10:31:00Z"
    }
  ]
}' "Batch Ingest Meter Readings"

# Test 4: Batch ingest vehicle readings
test_endpoint "POST" "/v1/ingest/vehicle/batch" '{
  "data": [
    {
      "vehicleId": "VEH001",
      "soc": 88.0,
      "kwhDeliveredDc": 0.102,
      "batteryTemp": 33.5,
      "timestamp": "2025-02-09T10:31:00Z"
    },
    {
      "vehicleId": "VEH002",
      "soc": 72.5,
      "kwhDeliveredDc": 0.119,
      "batteryTemp": 34.8,
      "timestamp": "2025-02-09T10:31:00Z"
    },
    {
      "vehicleId": "VEH003",
      "soc": 93.2,
      "kwhDeliveredDc": 0.108,
      "batteryTemp": 32.1,
      "timestamp": "2025-02-09T10:31:00Z"
    }
  ]
}' "Batch Ingest Vehicle Readings"

# Test 5: Get vehicle performance analytics
test_endpoint "GET" "/v1/analytics/performance/VEH001" "" "Get 24-Hour Performance Analytics for VEH001"

# Test 6: Refresh materialized views
test_endpoint "POST" "/v1/analytics/refresh-views" "" "Refresh Materialized Views"

# Test 7: Verify the data was persisted - get analytics again
echo "Waiting 2 seconds for data propagation..."
sleep 2
test_endpoint "GET" "/v1/analytics/performance/VEH001" "" "Verify Analytics After Ingestion"

echo "======================================"
echo -e "${GREEN}All tests completed!${NC}"
echo "======================================"
echo ""
echo "To view API documentation, visit: $API_BASE_URL/api"
echo ""
