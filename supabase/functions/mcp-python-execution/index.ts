import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface PythonRequest {
  sessionId: string;
  action: 'validate' | 'analyze' | 'format';
  code: string;
  params?: Record<string, any>;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('No authorization header');

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error('Unauthorized');

    const request = await req.json() as PythonRequest;
    const { sessionId, action, code, params } = request;

    console.log('MCP Python Execution:', { sessionId, action, codeLength: code.length });

    let result: any;

    switch (action) {
      case 'validate':
        result = await validatePythonCode(code);
        break;
      case 'analyze':
        result = await analyzePythonCode(code);
        break;
      case 'format':
        result = await formatPythonCode(code, params);
        break;
      default:
        throw new Error(`Unsupported action: ${action}`);
    }

    const executionTime = Date.now() - startTime;

    // Log execution
    await logExecution(supabase, sessionId, 'python_execution', action, { codeLength: code.length }, result, executionTime, 'success');

    return new Response(JSON.stringify({
      success: true,
      action,
      result,
      executionTimeMs: executionTime
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    console.error('MCP Python Execution error:', error);

    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

// Python Code Validation
async function validatePythonCode(code: string): Promise<any> {
  const issues: string[] = [];
  const warnings: string[] = [];

  // Basic syntax checks
  if (!code.trim()) {
    issues.push('Code is empty');
    return { valid: false, issues, warnings };
  }

  // Check for common syntax issues
  const lines = code.split('\n');
  let inMultilineString = false;
  let openBrackets = 0;
  let openParens = 0;
  let openBraces = 0;

  lines.forEach((line, index) => {
    const trimmed = line.trim();

    // Check indentation (should be multiples of 4 or tabs)
    const leadingSpaces = line.match(/^(\s*)/)?.[1] || '';
    if (leadingSpaces.includes(' ') && leadingSpaces.includes('\t')) {
      warnings.push(`Line ${index + 1}: Mixed tabs and spaces`);
    }

    // Track brackets
    openBrackets += (line.match(/\[/g) || []).length - (line.match(/\]/g) || []).length;
    openParens += (line.match(/\(/g) || []).length - (line.match(/\)/g) || []).length;
    openBraces += (line.match(/\{/g) || []).length - (line.match(/\}/g) || []).length;

    // Check for common mistakes
    if (trimmed.match(/^elif\s/) && index === 0) {
      issues.push(`Line ${index + 1}: 'elif' without preceding 'if'`);
    }
    if (trimmed.match(/^else\s*:/) && index === 0) {
      issues.push(`Line ${index + 1}: 'else' without preceding 'if'`);
    }
    if (trimmed.match(/^except\s/) && index === 0) {
      issues.push(`Line ${index + 1}: 'except' without preceding 'try'`);
    }

    // Check for bare except
    if (trimmed === 'except:') {
      warnings.push(`Line ${index + 1}: Bare 'except' clause - consider specifying exception type`);
    }
  });

  if (openBrackets !== 0) {
    issues.push(`Unmatched square brackets: ${openBrackets > 0 ? 'missing ]' : 'extra ]'}`);
  }
  if (openParens !== 0) {
    issues.push(`Unmatched parentheses: ${openParens > 0 ? 'missing )' : 'extra )'}`);
  }
  if (openBraces !== 0) {
    issues.push(`Unmatched braces: ${openBraces > 0 ? 'missing }' : 'extra }'}`);
  }

  return {
    valid: issues.length === 0,
    issues,
    warnings,
    lineCount: lines.length
  };
}

// Python Code Analysis
async function analyzePythonCode(code: string): Promise<any> {
  const lines = code.split('\n');
  const imports: string[] = [];
  const functions: string[] = [];
  const classes: string[] = [];
  const dependencies: string[] = [];

  lines.forEach(line => {
    const trimmed = line.trim();

    // Extract imports
    if (trimmed.startsWith('import ') || trimmed.startsWith('from ')) {
      imports.push(trimmed);

      // Extract dependency names
      const match = trimmed.match(/(?:from|import)\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
      if (match && match[1]) {
        dependencies.push(match[1]);
      }
    }

    // Extract function definitions
    if (trimmed.startsWith('def ')) {
      const funcMatch = trimmed.match(/def\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
      if (funcMatch) functions.push(funcMatch[1]);
    }

    // Extract class definitions
    if (trimmed.startsWith('class ')) {
      const classMatch = trimmed.match(/class\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
      if (classMatch) classes.push(classMatch[1]);
    }
  });

  // Calculate complexity metrics
  const cyclomaticComplexity = calculateCyclomaticComplexity(code);
  const commentLines = lines.filter(l => l.trim().startsWith('#')).length;
  const codeLines = lines.filter(l => l.trim() && !l.trim().startsWith('#')).length;
  const commentRatio = codeLines > 0 ? commentLines / codeLines : 0;

  return {
    imports: Array.from(new Set(imports)),
    dependencies: Array.from(new Set(dependencies)),
    functions,
    classes,
    lineCount: lines.length,
    codeLines,
    commentLines,
    commentRatio: commentRatio.toFixed(2),
    cyclomaticComplexity,
    complexity: cyclomaticComplexity > 20 ? 'high' : cyclomaticComplexity > 10 ? 'medium' : 'low'
  };
}

// Calculate Cyclomatic Complexity
function calculateCyclomaticComplexity(code: string): number {
  const controlFlowKeywords = [
    /\bif\b/g,
    /\belif\b/g,
    /\bfor\b/g,
    /\bwhile\b/g,
    /\bexcept\b/g,
    /\band\b/g,
    /\bor\b/g,
    /\bwith\b/g
  ];

  let complexity = 1; // Base complexity

  controlFlowKeywords.forEach(regex => {
    const matches = code.match(regex);
    if (matches) {
      complexity += matches.length;
    }
  });

  return complexity;
}

// Format Python Code (basic formatting rules)
async function formatPythonCode(code: string, params: any = {}): Promise<any> {
  const { indentSize = 4, maxLineLength = 88 } = params;

  let formatted = code;
  const recommendations: string[] = [];

  // Check line lengths
  const lines = code.split('\n');
  const longLines = lines
    .map((line, index) => ({ line, index, length: line.length }))
    .filter(item => item.length > maxLineLength);

  if (longLines.length > 0) {
    recommendations.push(`${longLines.length} lines exceed ${maxLineLength} characters`);
  }

  // Check for trailing whitespace
  const trailingWhitespace = lines.filter(line => line.match(/\s+$/));
  if (trailingWhitespace.length > 0) {
    recommendations.push(`${trailingWhitespace.length} lines have trailing whitespace`);
    formatted = lines.map(line => line.replace(/\s+$/, '')).join('\n');
  }

  // Check imports order (stdlib, third-party, local)
  const importLines = lines.filter(line =>
    line.trim().startsWith('import ') || line.trim().startsWith('from ')
  );

  if (importLines.length > 1) {
    recommendations.push('Consider organizing imports: stdlib, third-party, local');
  }

  return {
    formatted,
    changes: recommendations.length,
    recommendations,
    formattedLineCount: formatted.split('\n').length
  };
}

// Logging Utility
async function logExecution(
  supabase: any,
  sessionId: string,
  mcpServer: string,
  toolName: string,
  inputParams: any,
  outputResult: any,
  executionTimeMs: number,
  status: string,
  errorMessage?: string
): Promise<void> {
  try {
    await supabase
      .from('mcp_execution_logs')
      .insert({
        session_id: sessionId,
        mcp_server: mcpServer,
        tool_name: toolName,
        input_params: inputParams,
        output_result: outputResult,
        execution_time_ms: executionTimeMs,
        status,
        error_message: errorMessage
      });
  } catch (error) {
    console.error('Error logging execution:', error);
  }
}
