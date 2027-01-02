# Close Call on AWS: one table, three small programs, one public address.
# The state file stays on this computer and is not in Git.

terraform {
  required_providers {
    aws     = { source = "hashicorp/aws", version = "~> 6.28" }
    archive = { source = "hashicorp/archive", version = "~> 2.7" }
  }
}

provider "aws" {
  region  = "ap-south-1"
  profile = "closecall"
}

variable "website" {
  description = "The only website whose pages may call our address"
  default     = "https://closecall-9f9u.onrender.com"
}

variable "server_zip" {
  description = "Made by: cargo lambda build --release --output-format zip"
  default     = "../server/target/lambda/server/bootstrap.zip"
}

variable "agent_file" {
  description = "Made by: npm run build"
  default     = "../agent/dist/index.mjs"
}

data "aws_caller_identity" "me" {}

locals {
  account = data.aws_caller_identity.me.account_id
  lambda  = "arn:aws:lambda:ap-south-1:${local.account}:function"

  table_access = {
    Effect   = "Allow"
    Action   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem"]
    Resource = aws_dynamodb_table.data.arn
  }

  # What each program may do, besides writing its own log.
  access = {
    user-door = [
      local.table_access,
      { Effect = "Allow", Action = ["lambda:InvokeFunction"], Resource = "${local.lambda}:closecall-ai" },
      # The address and key of our n8n workflow. Made by hand, so the key is never in this folder.
      {
        Effect   = "Allow"
        Action   = ["secretsmanager:GetSecretValue"]
        Resource = "arn:aws:secretsmanager:ap-south-1:${local.account}:secret:closecall-n8n-??????"
      },
    ]
    agent-door = [local.table_access]
    # The AI has no access to the table, and cannot reach Riya's door.
    ai = [
      { Effect = "Allow", Action = ["lambda:InvokeFunction"], Resource = "${local.lambda}:closecall-agent-door" },
      {
        Effect = "Allow"
        Action = ["bedrock:InvokeModel"]
        Resource = [
          "arn:aws:bedrock:ap-south-1:${local.account}:inference-profile/global.amazon.nova-2-lite-v1:0",
          "arn:aws:bedrock:*::foundation-model/amazon.nova-2-lite-v1:0",
        ]
      },
    ]
  }
}

# ---------- Where visitors are kept ----------

resource "aws_dynamodb_table" "data" {
  name         = "closecall-data"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "id"

  attribute {
    name = "id"
    type = "S"
  }

  # Visitors are deleted about two days after their last change.
  ttl {
    attribute_name = "delete_after"
    enabled        = true
  }

  # A limit on speed, so spam cannot cost much.
  on_demand_throughput {
    max_read_request_units  = 100
    max_write_request_units = 50
  }
}

# ---------- What each program is allowed to do ----------

resource "aws_iam_role" "program" {
  for_each             = local.access
  name                 = "closecall-${each.key}"
  permissions_boundary = "arn:aws:iam::${local.account}:policy/CloseCallDev"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
      Condition = {
        StringEquals = { "aws:SourceAccount" = local.account }
        ArnLike      = { "aws:SourceArn" = "${local.lambda}:closecall-${each.key}" }
      }
    }]
  })
}

resource "aws_iam_role_policy" "program" {
  for_each = local.access
  name     = "access"
  role     = aws_iam_role.program[each.key].name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat(each.value, [{
      Effect   = "Allow"
      Action   = ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"]
      Resource = "arn:aws:logs:ap-south-1:${local.account}:log-group:/aws/lambda/closecall-${each.key}:*"
    }])
  })
}

# ---------- The guard: one program, two doors ----------

resource "aws_lambda_function" "door" {
  for_each = {
    user-door  = { seconds = 60, settings = { DOOR = "user", AI = "closecall-ai", CALENDAR = "closecall-n8n", LIMITS = "on" } }
    agent-door = { seconds = 10, settings = { DOOR = "agent" } }
  }

  function_name    = "closecall-${each.key}"
  role             = aws_iam_role.program[each.key].arn
  filename         = var.server_zip
  source_code_hash = filebase64sha256(var.server_zip)
  runtime          = "provided.al2023"
  architectures    = ["x86_64"]
  handler          = "bootstrap"
  memory_size      = 256
  timeout          = each.value.seconds

  environment {
    variables = merge(each.value.settings, { TABLE = aws_dynamodb_table.data.name })
  }

  depends_on = [aws_iam_role_policy.program]
}

# ---------- The AI ----------

data "archive_file" "agent" {
  type        = "zip"
  source_file = var.agent_file
  output_path = "${path.module}/.terraform/agent.zip"
}

resource "aws_lambda_function" "ai" {
  function_name    = "closecall-ai"
  role             = aws_iam_role.program["ai"].arn
  filename         = data.archive_file.agent.output_path
  source_code_hash = data.archive_file.agent.output_base64sha256
  runtime          = "nodejs24.x"
  architectures    = ["x86_64"]
  handler          = "index.handler"
  memory_size      = 512
  timeout          = 50

  environment {
    variables = { GUARD = "closecall-agent-door" }
  }

  depends_on = [aws_iam_role_policy.program]
}

# ---------- The only public address ----------

# With "NONE", the AWS plugin also adds the two permissions that let visitors in.
resource "aws_lambda_function_url" "public" {
  function_name      = aws_lambda_function.door["user-door"].function_name
  authorization_type = "NONE"

  cors {
    allow_origins = [var.website, "http://localhost:3000"]
    allow_methods = ["GET", "POST", "PUT"]
    allow_headers = ["content-type", "x-session"]
    max_age       = 3600
  }
}

output "address" {
  description = "Put this in Render as NEXT_PUBLIC_API_BASE_URL"
  value       = aws_lambda_function_url.public.function_url
}
