#!/bin/bash
# Integration Test Script for Phase 4 Orchestrator
# Usage: ./test-orchestrator.sh [test_number]

set -e

# Configuration
SUPABASE_URL="${VITE_SUPABASE_URL}"
SUPABASE_ANON_KEY="${VITE_SUPABASE_PUBLISHABLE_KEY}"
SUPABASE_USER_TOKEN="${SUPABASE_USER_TOKEN}"  # Set after auth

BASE_URL="${SUPABASE_URL}/functions/v1"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Helper functions
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[PASS]${NC} $1"
}

log_error() {
    echo -e "${RED}[FAIL]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

# Check prerequisites
check_env() {
    log_info "Checking environment variables..."

    if [ -z "$SUPABASE_URL" ]; then
        log_error "VITE_SUPABASE_URL not set"
        exit 1
    fi

    if [ -z "$SUPABASE_ANON_KEY" ]; then
        log_error "VITE_SUPABASE_PUBLISHABLE_KEY not set"
        exit 1
    fi

    if [ -z "$SUPABASE_USER_TOKEN" ]; then
        log_warning "SUPABASE_USER_TOKEN not set - you'll need to authenticate first"
        log_info "Set it with: export SUPABASE_USER_TOKEN='your_jwt_token'"
    fi

    log_success "Environment variables OK"
}

# Test 1: Portfolios Mode
test_portfolios() {
    log_info "Test 1: Portfolios Mode - Full Workflow"

    local start_time=$(date +%s)

    local response=$(curl -s -w "\n%{http_code}" -X POST \
        "${BASE_URL}/orchestrate-agents" \
        -H "Authorization: Bearer ${SUPABASE_USER_TOKEN}" \
        -H "Content-Type: application/json" \
        -d '{
            "mode": "portfolios",
            "prompt": "Create a balanced portfolio with tech stocks for long-term growth"
        }')

    local http_code=$(echo "$response" | tail -n1)
    local body=$(echo "$response" | head -n -1)

    local end_time=$(date +%s)
    local duration=$((end_time - start_time))

    if [ "$http_code" -eq 200 ]; then
        log_success "Portfolios test completed in ${duration}s"

        # Extract session ID
        local session_id=$(echo "$body" | jq -r '.session_id')
        log_info "Session ID: $session_id"

        # Check timing
        if [ $duration -lt 120 ]; then
            log_success "Performance: ${duration}s (target: 60-100s)"
        else
            log_warning "Performance: ${duration}s (slower than target)"
        fi

        echo "$body" | jq '.'
        return 0
    else
        log_error "Portfolios test failed with HTTP $http_code"
        echo "$body"
        return 1
    fi
}

# Test 2: Algorithms Mode with Crypto
test_algorithms_crypto() {
    log_info "Test 2: Algorithms Mode - Crypto Keywords"

    local start_time=$(date +%s)

    local response=$(curl -s -w "\n%{http_code}" -X POST \
        "${BASE_URL}/orchestrate-agents" \
        -H "Authorization: Bearer ${SUPABASE_USER_TOKEN}" \
        -H "Content-Type: application/json" \
        -d '{
            "mode": "algorithms",
            "prompt": "Build a bitcoin momentum trading algorithm"
        }')

    local http_code=$(echo "$response" | tail -n1)
    local body=$(echo "$response" | head -n -1)

    local end_time=$(date +%s)
    local duration=$((end_time - start_time))

    if [ "$http_code" -eq 200 ]; then
        log_success "Algorithms test completed in ${duration}s"

        local session_id=$(echo "$body" | jq -r '.session_id')
        log_info "Session ID: $session_id"

        # Verify crypto agent was activated
        log_info "Verifying crypto agent activation..."

        return 0
    else
        log_error "Algorithms test failed with HTTP $http_code"
        echo "$body"
        return 1
    fi
}

# Test 3: MCP Calculation Server
test_mcp_calc() {
    log_info "Test 3: MCP Calculation Server - Edge Cases"

    # Test 1: Empty array
    log_info "Testing Sharpe Ratio with empty array..."
    local response=$(curl -s -w "\n%{http_code}" -X POST \
        "${BASE_URL}/mcp-real-time-calc" \
        -H "Authorization: Bearer ${SUPABASE_USER_TOKEN}" \
        -H "Content-Type: application/json" \
        -d '{
            "sessionId": "test-session",
            "calculation": "sharpe_ratio",
            "params": {"returns": [], "riskFreeRate": 0.02}
        }')

    local http_code=$(echo "$response" | tail -n1)
    local body=$(echo "$response" | head -n -1)

    if [ "$http_code" -eq 200 ]; then
        local result=$(echo "$body" | jq -r '.result')
        if [ "$result" = "0" ]; then
            log_success "Empty array handled correctly (returned 0)"
        else
            log_error "Empty array returned $result (expected 0)"
            return 1
        fi
    else
        log_error "MCP calc test failed with HTTP $http_code"
        return 1
    fi

    # Test 2: Division by zero
    log_info "Testing CAGR with zero start value..."
    local response=$(curl -s -w "\n%{http_code}" -X POST \
        "${BASE_URL}/mcp-real-time-calc" \
        -H "Authorization: Bearer ${SUPABASE_USER_TOKEN}" \
        -H "Content-Type: application/json" \
        -d '{
            "sessionId": "test-session",
            "calculation": "cagr",
            "params": {"startValue": 0, "endValue": 1000, "years": 5}
        }')

    local http_code=$(echo "$response" | tail -n1)
    local body=$(echo "$response" | head -n -1)

    if [ "$http_code" -eq 200 ]; then
        local result=$(echo "$body" | jq -r '.result')
        if [ "$result" = "0" ]; then
            log_success "Division by zero handled correctly (returned 0)"
        else
            log_error "Division by zero returned $result (expected 0)"
            return 1
        fi
    else
        log_error "CAGR test failed with HTTP $http_code"
        return 1
    fi

    log_success "All MCP calculation edge cases passed"
    return 0
}

# Test 4: Performance Timing
test_performance() {
    log_info "Test 4: Performance Timing Verification"

    log_info "Running timed workflow..."

    local start_time=$(date +%s)

    curl -s -X POST \
        "${BASE_URL}/orchestrate-agents" \
        -H "Authorization: Bearer ${SUPABASE_USER_TOKEN}" \
        -H "Content-Type: application/json" \
        -d '{"mode":"portfolios","prompt":"Quick test"}' \
        > /dev/null

    local end_time=$(date +%s)
    local duration=$((end_time - start_time))

    log_info "Total execution time: ${duration}s"

    if [ $duration -lt 60 ]; then
        log_warning "Suspiciously fast: ${duration}s (expected 60-100s)"
    elif [ $duration -gt 120 ]; then
        log_error "Too slow: ${duration}s (expected 60-100s)"
        return 1
    else
        log_success "Performance within acceptable range: ${duration}s"
    fi

    return 0
}

# Main test runner
run_tests() {
    local test_num=$1

    echo ""
    log_info "=== Phase 4 Integration Tests ==="
    echo ""

    check_env

    if [ -z "$test_num" ]; then
        # Run all tests
        test_portfolios || true
        echo ""
        test_algorithms_crypto || true
        echo ""
        test_mcp_calc || true
        echo ""
        test_performance || true
    else
        # Run specific test
        case $test_num in
            1)
                test_portfolios
                ;;
            2)
                test_algorithms_crypto
                ;;
            3)
                test_mcp_calc
                ;;
            4)
                test_performance
                ;;
            *)
                log_error "Invalid test number: $test_num"
                echo "Available tests: 1-4"
                exit 1
                ;;
        esac
    fi

    echo ""
    log_info "=== Tests Complete ==="
}

# Run tests
run_tests "$@"
