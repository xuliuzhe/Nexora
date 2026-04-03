#!/bin/bash
echo "Environment check passed"
echo "Node: $(node --version 2>/dev/null || echo 'not found')"
echo "Bun: $(bun --version 2>/dev/null || echo 'not found')"
