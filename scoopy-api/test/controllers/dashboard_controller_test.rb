require "test_helper"

class DashboardControllerTest < ActionDispatch::IntegrationTest
  setup do
    @user = User.create!(email: "dashboard.user.#{SecureRandom.uuid}@example.com", password: "123456")
    post user_session_url, params: { user: { email: @user.email, password: "123456" } }, as: :json
    @auth_headers = { "Authorization" => "Bearer #{response.parsed_body.fetch("token")}" }
  end

  test "recent price drops require authentication" do
    get "/dashboard/recent_price_drops", as: :json

    assert_response :unauthorized
  end

  test "returns the latest real price decrease and excludes a later increase" do
    brand = Brand.create!(name: "Dashboard drop brand")
    category = Category.create!(name: "Dashboard drop category")
    provider = providers(:one)

    dropped_product = Product.create!(name: "Dashboard dropped product", brand: brand, category: category)
    dropped_listing = dropped_product.providers_products.create!(provider: provider, ssn: "dashboard-drop-#{SecureRandom.uuid}")
    drop_observed_at = Time.utc(2025, 1, 2, 12)
    record_price(dropped_listing, 20, Time.utc(2025, 1, 1, 12))
    record_price(dropped_listing, 15, drop_observed_at)
    record_price(dropped_listing, 15, Time.utc(2025, 1, 3, 12))

    recovered_product = Product.create!(name: "Dashboard recovered product")
    recovered_listing = recovered_product.providers_products.create!(provider: provider, ssn: "dashboard-recovered-#{SecureRandom.uuid}")
    record_price(recovered_listing, 30, Time.utc(2025, 1, 1, 12))
    record_price(recovered_listing, 20, Time.utc(2025, 1, 2, 12))
    record_price(recovered_listing, 25, Time.utc(2025, 1, 3, 12))

    get "/dashboard/recent_price_drops", headers: @auth_headers, as: :json

    assert_response :success
    drops = response.parsed_body.fetch("price_drops")
    assert_equal [ dropped_product.id ], drops.map { |drop| drop.fetch("product_id") }

    drop = drops.first
    assert_equal dropped_product.name, drop.fetch("product_name")
    assert_equal brand.name, drop.fetch("brand_name")
    assert_equal category.name, drop.fetch("category_name")
    assert_equal provider.name, drop.fetch("provider_name")
    assert_in_delta 20.0, drop.fetch("previous_price"), 0.001
    assert_in_delta 15.0, drop.fetch("current_price"), 0.001
    assert_in_delta 25.0, drop.fetch("drop_percent"), 0.001
    assert_equal drop_observed_at.to_i, Time.iso8601(drop.fetch("changed_at")).to_i
  end

  test "returns at most three products ordered by their most recent decreases" do
    provider = providers(:one)
    products = 4.times.map do |index|
      product = Product.create!(name: "Dashboard recent product #{index}")
      listing = product.providers_products.create!(provider: provider, ssn: "dashboard-recent-#{SecureRandom.uuid}")
      observed_at = Time.utc(2025, 2, index + 1, 12)
      record_price(listing, 10 + index, observed_at - 1.hour)
      record_price(listing, 5 + index, observed_at)
      product
    end

    get "/dashboard/recent_price_drops", headers: @auth_headers, as: :json

    assert_response :success
    drops = response.parsed_body.fetch("price_drops")
    assert_equal 3, drops.length
    assert_equal products.last(3).reverse.map(&:id), drops.map { |drop| drop.fetch("product_id") }
  end

  private

  def record_price(listing, price, created_at)
    PriceHistory.create!(
      product: listing.product,
      provider: listing.provider,
      providers_product: listing,
      product_presentation: listing.product_presentation,
      price: price,
      currency: "EUR",
      created_at: created_at,
      updated_at: created_at
    )
  end
end
