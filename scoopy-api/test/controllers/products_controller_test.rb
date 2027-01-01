require "test_helper"

class ProductsControllerTest < ActionDispatch::IntegrationTest
  module ConcurrentSaveFailure
    def save!(...)
      if Thread.current[:simulate_providers_product_save_conflict]
        raise ActiveRecord::RecordNotUnique
      end

      super
    end
  end

  ProvidersProduct.prepend(ConcurrentSaveFailure) unless ProvidersProduct.ancestors.include?(ConcurrentSaveFailure)

  setup do
    @product = products(:one)
    @user = User.create!(email: "products.user.#{SecureRandom.uuid}@example.com", password: "123456")
    @admin = User.create!(email: "products.admin.#{SecureRandom.uuid}@example.com", password: "123456", role: :admin)
    @auth_headers = {
      "Authorization" => "Bearer #{sign_in(@user)}"
    }
    @admin_auth_headers = {
      "Authorization" => "Bearer #{sign_in(@admin)}"
    }
  end

  def sign_in(user)
    post user_session_url, params: { user: { email: user.email, password: "123456" } }, as: :json
    response.parsed_body.fetch("token")
  end

  test "should get index with products" do
    product = Product.create!(name: "Example product")
    provider = Provider.create!(name: "Example provider", url: "https://example.com")
    product.providers_products.create!(provider: provider, ssn: "12345")

    get products_url, headers: @auth_headers, as: :json

    assert_response :success
    body = response.parsed_body
    assert_not_empty body.fetch("products")

    product_payload = body.fetch("products").find { |item| item["id"] == product.id }
    assert_not_nil product_payload
    assert_equal product.name, product_payload.fetch("name")
    assert_equal Product.count, body.dig("pagination", "total_count")
    assert_equal 10, body.dig("pagination", "per_page")
  end

  test "should filter products by partial name match" do
    matching_product = Product.create!(name: "Gel asd limpiador")
    Product.create!(name: "Crema hidratante")

    get products_url, params: { filter: "asd" }, headers: @auth_headers

    assert_response :success
    product_names = response.parsed_body.fetch("products").map { |product_payload| product_payload["name"] }
    assert_includes product_names, matching_product.name
    assert product_names.all? { |name| name.downcase.include?("asd") }
  end

  test "should filter products case insensitively" do
    matching_product = Product.create!(name: "Suero AsD facial")

    get products_url, params: { filter: "asd" }, headers: @auth_headers

    assert_response :success
    product_names = response.parsed_body.fetch("products").map { |product_payload| product_payload["name"] }
    assert_includes product_names, matching_product.name
  end

  test "should search products by provider reference and rank exact names first" do
    prefix_match = Product.create!(name: "Dodot pañales sensitive")
    exact_match = Product.create!(name: "Dodot")
    reference_match = Product.create!(name: "Different product")
    listing = reference_match.providers_products.create!(provider: providers(:one), ssn: "REF-SEARCH-123")

    get products_url, params: { filter: "dodot", sort: "relevance", per_page: 10 }, headers: @auth_headers

    assert_response :success
    names = response.parsed_body.fetch("products").map { |item| item.fetch("name") }
    assert_equal [ exact_match.name, prefix_match.name ], names.first(2)

    get products_url, params: { filter: listing.ssn, per_page: 10 }, headers: @auth_headers

    assert_response :success
    assert_equal [ reference_match.id ], response.parsed_body.fetch("products").map { |item| item.fetch("id") }

    get products_url, params: { filter: reference_match.id.to_s, per_page: 10 }, headers: @auth_headers

    assert_response :success
    assert_equal [ reference_match.id ], response.parsed_body.fetch("products").map { |item| item.fetch("id") }
  end

  test "should filter by multiple brands and categories" do
    first_brand = Brand.create!(name: "First multi brand")
    second_brand = Brand.create!(name: "Second multi brand")
    ignored_brand = Brand.create!(name: "Ignored multi brand")
    first_category = Category.create!(name: "First multi category")
    second_category = Category.create!(name: "Second multi category")
    expected = Product.create!(name: "Multiple filter result", brand: second_brand, category: first_category)
    Product.create!(name: "Wrong category result", brand: first_brand, category: second_category)
    Product.create!(name: "Wrong brand result", brand: ignored_brand, category: first_category)

    get products_url,
      params: { brand_ids: "#{first_brand.id},#{second_brand.id}", category_ids: first_category.id.to_s, per_page: 10 },
      headers: @auth_headers

    assert_response :success
    assert_equal [ expected.id ], response.parsed_body.fetch("products").map { |item| item.fetch("id") }
  end

  test "should return the latest offer on product list items" do
    product = Product.create!(name: "Product with recent offer")
    listing = product.providers_products.create!(provider: providers(:one), ssn: "LATEST-PRICE-123")
    older_price = PriceHistory.create!(
      product: product, provider: listing.provider, providers_product: listing,
      product_presentation: listing.product_presentation, price: 14.99, currency: "EUR", created_at: 1.day.ago
    )
    latest_price = PriceHistory.create!(
      product: product, provider: listing.provider, providers_product: listing,
      product_presentation: listing.product_presentation, price: 10.99, currency: "EUR", created_at: 1.hour.ago
    )

    get products_url, params: { filter: product.name }, headers: @auth_headers

    assert_response :success
    offer = response.parsed_body.fetch("products").sole.fetch("latest_offer")
    assert_equal latest_price.price.to_f, offer.fetch("price")
    assert_equal listing.ssn, offer.fetch("ssn")
    assert_equal listing.provider.name, offer.fetch("provider_name")
    assert_not_equal older_price.price.to_f, offer.fetch("price")
  end

  test "should filter and paginate products by category and brand" do
    category = Category.create!(name: "Category filter test")
    brand = Brand.create!(name: "Brand filter test")
    matching_product = Product.create!(name: "Filtered product", category: category, brand: brand)
    Product.create!(name: "Other product", category: category)
    Product.create!(name: "Different category product", brand: brand)

    get products_url, params: { category_id: category.id, brand_id: brand.id, page: 1, per_page: 1 }, headers: @auth_headers

    assert_response :success
    body = response.parsed_body
    assert_equal [ matching_product.id ], body.fetch("products").map { |item| item.fetch("id") }
    assert_equal 1, body.dig("pagination", "total_count")
    assert_equal 1, body.dig("pagination", "total_pages")
    assert_equal 1, body.dig("pagination", "page")
  end

  test "should return alphabetically ordered pages with pagination metadata" do
    category = Category.create!(name: "Alphabetical pagination category")
    %w[Cherry Apricot Banana].each do |name|
      Product.create!(name: name, category: category)
    end

    get products_url, params: { category_id: category.id, page: 2, per_page: 2 }, headers: @auth_headers

    assert_response :success
    body = response.parsed_body
    assert_equal [ "Cherry" ], body.fetch("products").map { |item| item.fetch("name") }
    assert_equal 3, body.dig("pagination", "total_count")
    assert_equal 2, body.dig("pagination", "total_pages")
    assert_equal 2, body.dig("pagination", "page")
  end

  test "should return an empty page beyond the last product page" do
    get products_url, params: { page: 999, per_page: 10 }, headers: @auth_headers

    assert_response :success
    assert_empty response.parsed_body.fetch("products")
    assert_equal Product.count, response.parsed_body.dig("pagination", "total_count")
  end

  test "should reject invalid pagination and filter parameters" do
    [
      { page: 0 },
      { per_page: 101 },
      { category_id: "invalid" },
      { brand_id: -1 }
    ].each do |params|
      get products_url, params: params, headers: @auth_headers

      assert_response :bad_request
      assert_equal "invalid pagination or filter parameters", response.parsed_body.fetch("error")
    end
  end

  test "should return error for unsupported query params" do
    get products_url, params: { filters: "Lucas" }, headers: @auth_headers

    assert_response :bad_request
    assert_equal "unsupported parameter", response.parsed_body["error"]
  end

  test "should reject invalid JSON payloads for verification" do
    post verify_products_url, params: "{not json", headers: @auth_headers.merge("CONTENT_TYPE" => "application/json")

    assert_response :bad_request
    assert_equal "Invalid JSON payload", response.parsed_body["error"]
  end

  test "should reject verification batches larger than the allowed limit" do
    items = Array.new(6) { { provider_id: 1, ssn: "ABC123" } }

    post verify_products_url, params: items.to_json, headers: @auth_headers.merge("CONTENT_TYPE" => "application/json")

    assert_response :bad_request
    assert_equal "Request must include between 1 and 5 items", response.parsed_body["error"]
  end

  test "should enqueue verification and return an accepted batch" do
    assert_enqueued_with(job: ProductVerificationItemJob) do
      post verify_products_url, params: [ { provider_id: 1, ssn: "ABC123" } ].to_json, headers: @auth_headers.merge("CONTENT_TYPE" => "application/json")
    end

    assert_response :accepted
    assert_equal "pending", response.parsed_body["status"]
    assert_equal 1, ProductVerificationBatch.last.items.count
  end

  test "should rate limit recent verification requests" do
    5.times do
      ProductVerificationBatch.create!(user: @user, status: :completed, total: 1, success_count: 1)
    end

    post verify_products_url, params: [ { provider_id: 1, ssn: "ABC123" } ].to_json, headers: @auth_headers.merge("CONTENT_TYPE" => "application/json")

    assert_response :too_many_requests
    assert_equal "rate_limited", response.parsed_body["error"]
  end

  test "should return service unavailable when verification cannot be queued" do
    original_perform_later = ProductVerificationItemJob.method(:perform_later)
    ProductVerificationItemJob.singleton_class.define_method(:perform_later) do |_item_id|
      raise ActiveJob::EnqueueError, "queue unavailable"
    end

    begin
      post verify_products_url, params: [ { provider_id: 1, ssn: "ABC123" } ].to_json, headers: @auth_headers.merge("CONTENT_TYPE" => "application/json")
    ensure
      ProductVerificationItemJob.singleton_class.define_method(:perform_later, original_perform_later)
    end

    assert_response :service_unavailable
    assert_equal "verification_unavailable", response.parsed_body["error"]
    assert ProductVerificationBatch.last.failed?
  end

  test "should return the verification batch status to its owner" do
    batch = ProductVerificationBatch.create!(user: @user, status: :completed, total: 1, success_count: 1)
    batch.items.create!(position: 0, provider_id: "1", ssn: "ABC123", status: :completed, screenshot: "/screenshots/example.png", product_name: "Detected product", brand_name: "Detected brand")

    get "/products/verification_batches/#{batch.id}", headers: @auth_headers, as: :json

    assert_response :success
    assert_equal "completed", response.parsed_body["status"]
    assert_equal "/screenshots/example.png", response.parsed_body.dig("data", 0, "screenshot")
    assert_equal 0, response.parsed_body.dig("data", 0, "position")
    assert_equal "Detected product", response.parsed_body.dig("data", 0, "product_name")
    assert_equal "Detected brand", response.parsed_body.dig("data", 0, "brand_name")
  end

  test "should not mark an in-progress verification batch as all failed" do
    batch = ProductVerificationBatch.create!(user: @user, status: :pending, total: 1)

    get "/products/verification_batches/#{batch.id}", headers: @auth_headers, as: :json

    assert_response :success
    assert_equal "pending", response.parsed_body["status"]
    assert_equal false, response.parsed_body.dig("meta", "all_failed")
  end

  test "should not expose another user's verification batch" do
    other_user = User.create!(email: "other.products.user.#{SecureRandom.uuid}@example.com", password: "123456")
    batch = ProductVerificationBatch.create!(user: other_user, status: :pending, total: 1)

    get "/products/verification_batches/#{batch.id}", headers: @auth_headers, as: :json

    assert_response :not_found
  end

  test "should reject invalid screenshot filenames with 404" do
    get "/screenshots/not-valid.png", headers: @auth_headers, as: :json

    assert_response :not_found
  end

  test "should require authentication to access screenshots" do
    get "/screenshots/#{SecureRandom.uuid}.png", as: :json

    assert_response :unauthorized
  end

  test "should create product" do
    provider = Provider.create!(name: "New provider", url: "https://new.example.com")

    assert_difference("Product.count") do
      post products_url, params: {
        name: "New product #{SecureRandom.uuid}",
        provider_products: [ { provider_id: provider.id, ssn: "NEW-SSN" } ]
      }, headers: @auth_headers, as: :json
    end

    assert_response :created
  end

  test "should create and associate a new brand only when brand_name is provided" do
    provider = Provider.create!(name: "New brand provider", url: "https://new-brand.example.com")
    new_brand_name = "Brand to opt in #{SecureRandom.hex(4)}"

    assert_difference([ "Product.count", "Brand.count" ], 1) do
      post products_url, params: {
        name: "Product with opted-in brand",
        brand_name: new_brand_name,
        provider_products: [ { provider_id: provider.id, ssn: "OPT-IN-SSN" } ]
      }, headers: @auth_headers, as: :json
    end

    assert_response :created
    product = Product.find(response.parsed_body.fetch("id"))
    assert_equal new_brand_name, product.brand.name
  end

  test "should leave the product without a brand when brand_name is omitted" do
    provider = Provider.create!(name: "Unbranded provider", url: "https://unbranded.example.com")

    assert_no_difference("Brand.count") do
      post products_url, params: {
        name: "Product without a brand",
        provider_products: [ { provider_id: provider.id, ssn: "NO-BRAND-SSN" } ]
      }, headers: @auth_headers, as: :json
    end

    assert_response :created
    product = Product.find(response.parsed_body.fetch("id"))
    assert_nil product.brand_id
  end

  test "should reject creating a duplicate provider and SSN pair" do
    provider = Provider.create!(name: "Duplicate provider", url: "https://duplicate.example.com")
    existing_product = Product.create!(name: "Existing product")
    existing_product.providers_products.create!(provider: provider, ssn: "DUPLICATE-SSN")

    assert_no_difference("Product.count") do
      post products_url, params: {
        name: "Duplicate product",
        provider_products: [ { provider_id: provider.id, ssn: "DUPLICATE-SSN" } ]
      }, headers: @auth_headers, as: :json
    end

    assert_response :bad_request
    assert_equal "duplicate_ssn", response.parsed_body.dig("errors", 0, "error")
    assert_equal existing_product.id, response.parsed_body.dig("errors", 0, "existing_product_id")
  end

  test "should translate a concurrent provider and SSN conflict" do
    provider = Provider.create!(name: "Concurrent provider", url: "https://concurrent.example.com")
    existing_product = Product.create!(name: "Concurrent existing product")
    existing_product.providers_products.create!(provider: provider, ssn: "CONCURRENT-SSN")
    Thread.current[:simulate_providers_product_save_conflict] = true

    post products_url, params: {
      name: "Concurrent product",
      provider_products: [ { provider_id: provider.id, ssn: "CONCURRENT-SSN" } ]
    }, headers: @auth_headers, as: :json

    assert_response :bad_request
    assert_equal "duplicate_ssn", response.parsed_body.dig("errors", 0, "error")
  ensure
    Thread.current[:simulate_providers_product_save_conflict] = false
  end

  test "should show product with providers_products" do
    product = Product.create!(name: "Example product")
    provider = Provider.create!(name: "Example provider", url: "https://example.com")
    product.providers_products.create!(provider: provider, ssn: "12345")

    get product_url(product), headers: @auth_headers, as: :json

    assert_response :success
    body = response.parsed_body
    assert_equal [ "Example provider" ], body.dig("providers_products").map { |provider_product| provider_product["provider_name"] }
  end

  test "should update product" do
    patch product_url(@product), params: { product: { name: "Updated product" } }, headers: @admin_auth_headers, as: :json
    assert_response :success
  end

  test "should reject an invalid product name on update" do
    original_name = @product.name

    patch product_url(@product), params: { product: { name: "A" } }, headers: @admin_auth_headers, as: :json

    assert_response :unprocessable_content
    assert_equal original_name, @product.reload.name
    assert_equal "validation_failed", response.parsed_body.dig("errors", 0, "error")
  end

  test "should update an existing provider product" do
    provider = Provider.create!(name: "Update provider", url: "https://update.example.com")
    providers_product = @product.providers_products.create!(provider: provider, ssn: "12345")

    assert_no_difference("ProvidersProduct.count") do
      patch product_url(@product), params: {
        product: {
          providers_products_attributes: [ { provider_id: provider.id, ssn: " UPDATED-SSN " } ]
        }
      }, headers: @admin_auth_headers, as: :json
    end

    assert_response :success
    assert_equal "UPDATED-SSN", providers_product.reload.ssn
  end

  test "should reject updating to a provider and SSN pair used by another product" do
    provider = Provider.create!(name: "Duplicate update provider", url: "https://duplicate-update.example.com")
    other_product = Product.create!(name: "Other product")
    other_product.providers_products.create!(provider: provider, ssn: "TAKEN-SSN")
    providers_product = @product.providers_products.create!(provider: provider, ssn: "AVAILABLE-SSN")

    patch product_url(@product), params: {
      product: {
        providers_products_attributes: [ { provider_id: provider.id, ssn: "TAKEN-SSN" } ]
      }
    }, headers: @admin_auth_headers, as: :json

    assert_response :bad_request
    assert_equal "duplicate_ssn", response.parsed_body.dig("errors", 0, "error")
    assert_equal "AVAILABLE-SSN", providers_product.reload.ssn
  end

  test "should normalize SSN before checking duplicate provider pairs on update" do
    provider = Provider.create!(name: "Normalized update provider", url: "https://normalized-update.example.com")
    other_product = Product.create!(name: "Normalized other product")
    other_product.providers_products.create!(provider: provider, ssn: "TAKEN-SSN")
    providers_product = @product.providers_products.create!(provider: provider, ssn: "AVAILABLE-SSN")

    patch product_url(@product), params: {
      product: {
        providers_products_attributes: [ { provider_id: provider.id, ssn: " TAKEN-SSN " } ]
      }
    }, headers: @admin_auth_headers, as: :json

    assert_response :bad_request
    assert_equal "duplicate_ssn", response.parsed_body.dig("errors", 0, "error")
    assert_equal "AVAILABLE-SSN", providers_product.reload.ssn
  end

  test "should preserve SSN when it is omitted from an update" do
    provider = Provider.create!(name: "Omitted SSN provider", url: "https://omitted-ssn.example.com")
    providers_product = @product.providers_products.create!(provider: provider, ssn: "UNCHANGED-SSN")

    patch product_url(@product), params: {
      product: {
        providers_products_attributes: [ { provider_id: provider.id } ]
      }
    }, headers: @admin_auth_headers, as: :json

    assert_response :success
    assert_equal "UNCHANGED-SSN", providers_product.reload.ssn
  end

  test "should reject a blank SSN on update without clearing the existing value" do
    provider = Provider.create!(name: "Blank SSN provider", url: "https://blank-ssn.example.com")
    providers_product = @product.providers_products.create!(provider: provider, ssn: "UNCHANGED-SSN")

    patch product_url(@product), params: {
      product: {
        providers_products_attributes: [ { provider_id: provider.id, ssn: "   " } ]
      }
    }, headers: @admin_auth_headers, as: :json

    assert_response :bad_request
    assert_equal "ssn cannot be blank", response.parsed_body["error"]
    assert_equal "UNCHANGED-SSN", providers_product.reload.ssn
  end

  test "should reject an overlong SSN on update without changing the product" do
    provider = Provider.create!(name: "Overlong SSN provider", url: "https://overlong-ssn.example.com")
    providers_product = @product.providers_products.create!(provider: provider, ssn: "UNCHANGED-SSN")

    patch product_url(@product), params: {
      product: {
        name: "Should roll back",
        providers_products_attributes: [ { provider_id: provider.id, ssn: "A" * 201 } ]
      }
    }, headers: @admin_auth_headers, as: :json

    assert_response :unprocessable_content
    assert_equal "Example product", @product.reload.name
    assert_equal "UNCHANGED-SSN", providers_product.reload.ssn
    assert_equal "validation_failed", response.parsed_body.dig("errors", 0, "error")
  end

  test "should destroy an existing provider product when _destroy is true" do
    provider = Provider.create!(name: "Delete provider", url: "https://delete.example.com")
    providers_product = @product.providers_products.create!(provider: provider, ssn: "12345")

    assert_difference("ProvidersProduct.count", -1) do
      patch product_url(@product), params: {
        product: {
          providers_products_attributes: [ { provider_id: provider.id, _destroy: "true" } ]
        }
      }, headers: @admin_auth_headers, as: :json
    end

    assert_response :success
    assert_not ProvidersProduct.exists?(product_id: @product.id, provider_id: provider.id)
  end

  test "should not destroy a provider product when _destroy is false" do
    provider = Provider.create!(name: "Keep provider", url: "https://keep.example.com")
    providers_product = @product.providers_products.create!(provider: provider, ssn: "12345")

    assert_no_difference("ProvidersProduct.count") do
      patch product_url(@product), params: {
        product: {
          providers_products_attributes: [ { provider_id: provider.id, _destroy: "false", ssn: "UPDATED-SSN" } ]
        }
      }, headers: @admin_auth_headers, as: :json
    end

    assert_response :success
    assert_equal "UPDATED-SSN", providers_product.reload.ssn
  end

  test "should return not found when updating a missing provider product" do
    patch product_url(@product), params: {
      product: { providers_products_attributes: [ { provider_id: -1, ssn: "UPDATED-SSN" } ] }
    }, headers: @admin_auth_headers, as: :json

    assert_response :not_found
  end

  test "should forbid a regular user from updating a product" do
    patch product_url(@product), params: { product: { name: "Updated product" } }, headers: @auth_headers, as: :json
    assert_response :forbidden
  end

  test "should destroy product" do
    assert_difference("Product.count", -1) do
      delete product_url(@product), headers: @admin_auth_headers, as: :json
    end

    assert_response :no_content
  end

  test "should forbid a regular user from destroying a product" do
    delete product_url(@product), headers: @auth_headers, as: :json
    assert_response :forbidden
  end

  test "should accept repeated providers with distinct identifiers in a verification batch" do
    items = [
      { provider_id: 1, ssn: "ABC123" },
      { provider_id: 1, ssn: "XYZ456" }
    ]

    post verify_products_url, params: items.to_json, headers: @auth_headers.merge("CONTENT_TYPE" => "application/json")

    assert_response :accepted
    assert_equal 2, ProductVerificationBatch.last.items.count
  end

  test "should reject duplicate provider and identifier pairs in a verification batch" do
    items = [
      { provider_id: 1, ssn: "ABC123" },
      { provider_id: 1, ssn: " ABC123 " }
    ]

    post verify_products_url, params: items.to_json, headers: @auth_headers.merge("CONTENT_TYPE" => "application/json")

    assert_response :bad_request
    assert_equal "Duplicate provider_id and ssn pairs are not allowed", response.parsed_body["error"]
  end

  test "should create a product with repeated providers and canonicalize an accent-insensitive brand" do
    provider = Provider.create!(name: "Repeated provider", url: "https://repeat.example.com")
    brand = Brand.create!(name: "Éclat Brand")

    assert_difference("Product.count") do
      post products_url, params: {
        name: "Two product variants",
        brand_name: "eclat brand",
        provider_products: [
          { provider_id: provider.id, ssn: "FIRST-SSN" },
          { provider_id: provider.id, ssn: "SECOND-SSN" }
        ]
      }, headers: @auth_headers, as: :json
    end

    assert_response :created
    product = Product.find(response.parsed_body.fetch("id"))
    assert_equal brand.id, product.brand_id
    assert_equal [ "FIRST-SSN", "SECOND-SSN" ], product.providers_products.order(:ssn).pluck(:ssn)
  end

  test "should reject an exact duplicate provider and identifier pair when creating a product" do
    provider = Provider.create!(name: "Repeated duplicate provider", url: "https://repeat-duplicate.example.com")

    assert_no_difference("Product.count") do
      post products_url, params: {
        name: "Invalid duplicate rows",
        provider_products: [
          { provider_id: provider.id, ssn: "SAME-SSN" },
          { provider_id: provider.id, ssn: " SAME-SSN " }
        ]
      }, headers: @auth_headers, as: :json
    end

    assert_response :bad_request
    assert_equal "duplicate provider_id and ssn pairs are not allowed", response.parsed_body.fetch("error")
  end
end
